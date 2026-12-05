import { type Prisma, PurchaseBillStatus, StockTransactionType } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { convertQuantityUnit } from '../inventory/unit-conversion';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../common/errors/app-error';
import type { ActorContext } from '../../common/types/actor';
import { parseUtcDate } from '../../common/utils/date';
import { lockRow, lockRows } from '../../common/utils/row-lock';
import { addDecimal, subtractDecimal, toDecimal } from '../../common/utils/decimal';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import { auditService } from '../audit/audit.service';
import type {
  CreatePurchaseBillInput,
  CreateSupplierInput,
  ListPurchaseBillsQuery,
  ListSuppliersQuery,
  RecordPurchasePaymentInput,
  RecordPurchaseReturnInput,
  UpdateSupplierInput,
} from './purchases.schema';

export class PurchasesService {
  async createSupplier(actor: ActorContext, input: CreateSupplierInput) {
    const existing = await prisma.supplier.findUnique({
      where: {
        restaurantId_name: {
          restaurantId: actor.restaurantId,
          name: input.name,
        },
      },
    });

    if (existing) {
      throw new ConflictError(`Supplier "${input.name}" already exists`, 'DUPLICATE_SUPPLIER');
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.supplier.create({
        data: {
          restaurantId: actor.restaurantId,
          name: input.name,
          phone: input.phone ?? null,
          address: input.address ?? null,
          gstNumber: input.gstNumber ?? null,
          notes: input.notes ?? null,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'SUPPLIER_CREATE',
          entityType: 'Supplier',
          entityId: created.id,
          requestId: actor.requestId,
          afterData: created,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });
  }

  async listSuppliers(restaurantId: string, query: ListSuppliersQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);
    const where: Prisma.SupplierWhereInput = {
      restaurantId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.hasOutstanding === true ? { outstandingBalance: { gt: 0 } } : {}),
      ...(query.hasOutstanding === false ? { outstandingBalance: { equals: 0 } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      prisma.supplier.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getSupplierById(restaurantId: string, id: string) {
    const supplier = await prisma.supplier.findFirst({
      where: { id, restaurantId },
      include: {
        bills: { orderBy: { billDate: 'desc' }, take: 20 },
      },
    });

    if (!supplier) {
      throw new NotFoundError('Supplier not found', 'SUPPLIER_NOT_FOUND');
    }

    return supplier;
  }

  async updateSupplier(actor: ActorContext, id: string, input: UpdateSupplierInput) {
    const existing = await prisma.supplier.findFirst({
      where: { id, restaurantId: actor.restaurantId },
    });

    if (!existing) {
      throw new NotFoundError('Supplier not found', 'SUPPLIER_NOT_FOUND');
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.supplier.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'SUPPLIER_UPDATE',
          entityType: 'Supplier',
          entityId: updated.id,
          requestId: actor.requestId,
          beforeData: existing,
          afterData: updated,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updated;
    });
  }

  async createPurchaseBill(actor: ActorContext, input: CreatePurchaseBillInput) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: input.supplierId, restaurantId: actor.restaurantId },
    });

    if (!supplier) {
      throw new NotFoundError('Supplier not found', 'SUPPLIER_NOT_FOUND');
    }

    if (!supplier.isActive) {
      throw new UnprocessableEntityError(
        `Supplier "${supplier.name}" is inactive`,
        'SUPPLIER_INACTIVE',
      );
    }

    const existingBill = await prisma.purchaseBill.findUnique({
      where: {
        restaurantId_supplierId_billNumber: {
          restaurantId: actor.restaurantId,
          supplierId: supplier.id,
          billNumber: input.billNumber,
        },
      },
    });

    if (existingBill) {
      throw new ConflictError(
        `Purchase bill "${input.billNumber}" already exists for supplier "${supplier.name}"`,
        'DUPLICATE_PURCHASE_BILL',
      );
    }

    let totalAmount = toDecimal(0);
    const itemsData = input.items.map((item) => {
      const quantity = toDecimal(item.quantity);
      const unitPrice = toDecimal(item.unitPrice);
      const lineTotal = quantity.mul(unitPrice).toDecimalPlaces(2);
      totalAmount = addDecimal(totalAmount, lineTotal);
      return {
        ingredientId: item.ingredientId ?? null,
        itemName: item.itemName,
        quantity,
        unitLabel: item.unitLabel,
        unitPrice,
        lineTotal,
        _inputUnit: item.inputUnit ?? null,
      };
    });

    const initialPaid = input.initialPayment
      ? toDecimal(input.initialPayment.amount)
      : toDecimal(0);
    if (initialPaid.greaterThan(totalAmount)) {
      throw new ValidationError(
        `Initial payment (${initialPaid.toFixed(2)}) cannot exceed bill total (${totalAmount.toFixed(2)})`,
      );
    }

    const outstandingBalance = subtractDecimal(totalAmount, initialPaid);
    const status = outstandingBalance.isZero()
      ? PurchaseBillStatus.PAID
      : initialPaid.greaterThan(0)
        ? PurchaseBillStatus.PARTIAL
        : PurchaseBillStatus.UNPAID;

    return prisma.$transaction(async (tx) => {
      // Serialise balance writers: supplier first, then every linked ingredient in id order.
      await lockRow(tx, 'suppliers', supplier.id);
      await lockRows(
        tx,
        'ingredients',
        itemsData.flatMap((item) => (item.ingredientId ? [item.ingredientId] : [])),
      );

      const createdBill = await tx.purchaseBill.create({
        data: {
          restaurantId: actor.restaurantId,
          supplierId: supplier.id,
          billNumber: input.billNumber,
          billDate: parseUtcDate(input.billDate, 'billDate'),
          totalAmount,
          totalPaid: initialPaid,
          totalReturned: toDecimal(0),
          outstandingBalance,
          status,
          notes: input.notes ?? null,
          items: {
            create: itemsData.map(({ _inputUnit: _, ...rest }) => rest),
          },
          ...(input.initialPayment
            ? {
                payments: {
                  create: {
                    supplierId: supplier.id,
                    amount: initialPaid,
                    paymentDate: parseUtcDate(input.initialPayment.paymentDate, 'paymentDate'),
                    paymentMethod: input.initialPayment.paymentMethod,
                    referenceNumber: input.initialPayment.referenceNumber ?? null,
                    notes: input.initialPayment.notes ?? null,
                  },
                },
              }
            : {}),
        },
        include: {
          supplier: { select: { id: true, name: true } },
          items: true,
          payments: true,
        },
      });

      if (outstandingBalance.greaterThan(0)) {
        await tx.supplier.update({
          where: { id: supplier.id },
          data: {
            outstandingBalance: { increment: outstandingBalance },
          },
        });
      }

      // Connect linked purchase items to ingredient inventory atomically
      const billDate = parseUtcDate(input.billDate, 'billDate');
      for (let i = 0; i < createdBill.items.length; i++) {
        const createdItem = createdBill.items[i];
        const rawDef = itemsData[i];
        if (!createdItem.ingredientId) continue;

        const ingredient = await tx.ingredient.findFirst({
          where: { id: createdItem.ingredientId, restaurantId: actor.restaurantId },
        });
        if (!ingredient) {
          throw new NotFoundError('Linked ingredient not found', 'INGREDIENT_NOT_FOUND');
        }

        const inputUnit = rawDef._inputUnit ?? ingredient.baseUnit;
        const convertedDelta = convertQuantityUnit(
          createdItem.quantity,
          inputUnit,
          ingredient.baseUnit,
        );
        const nextBalance = addDecimal(ingredient.currentStock, convertedDelta);
        // Stock is valued per BASE unit. unitPrice is per purchase unit (e.g. ₹60/kg while the
        // ingredient is tracked in grams), so derive the base-unit cost from the line total.
        const unitCost = convertedDelta.greaterThan(0)
          ? createdItem.lineTotal.div(convertedDelta).toDecimalPlaces(2)
          : createdItem.unitPrice;

        await tx.ingredient.update({
          where: { id: ingredient.id },
          data: {
            currentStock: nextBalance,
            lastUnitCost: unitCost,
          },
        });

        await tx.stockTransaction.create({
          data: {
            restaurantId: actor.restaurantId,
            ingredientId: ingredient.id,
            transactionType: StockTransactionType.PURCHASE_IN,
            quantityDelta: convertedDelta,
            inputQuantity: createdItem.quantity,
            inputUnit,
            unitCost,
            balanceAfter: nextBalance,
            transactionDate: billDate,
            referenceType: 'PurchaseItem',
            referenceId: createdItem.id,
            reason: `Purchase bill ${createdBill.billNumber}`,
          },
        });
      }

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'PURCHASE_BILL_CREATE',
          entityType: 'PurchaseBill',
          entityId: createdBill.id,
          requestId: actor.requestId,
          afterData: createdBill,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return createdBill;
    });
  }

  async listPurchaseBills(restaurantId: string, query: ListPurchaseBillsQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);
    const where: Prisma.PurchaseBillWhereInput = {
      restaurantId,
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.fromDate || query.toDate
        ? {
            billDate: {
              ...(query.fromDate ? { gte: parseUtcDate(query.fromDate, 'fromDate') } : {}),
              ...(query.toDate ? { lte: parseUtcDate(query.toDate, 'toDate') } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.purchaseBill.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ billDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { items: true, payments: true, returns: true } },
        },
      }),
      prisma.purchaseBill.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getPurchaseBillById(restaurantId: string, id: string) {
    const bill = await prisma.purchaseBill.findFirst({
      where: { id, restaurantId },
      include: {
        supplier: true,
        items: true,
        payments: { orderBy: { paymentDate: 'asc' } },
        returns: { orderBy: { returnDate: 'asc' } },
      },
    });

    if (!bill) {
      throw new NotFoundError('Purchase bill not found', 'PURCHASE_BILL_NOT_FOUND');
    }

    return bill;
  }

  async recordPurchasePayment(
    actor: ActorContext,
    billId: string,
    input: RecordPurchasePaymentInput,
  ) {
    return prisma.$transaction(async (tx) => {
      // Lock order (bill -> supplier -> ingredient) is shared by every balance writer.
      await lockRow(tx, 'purchase_bills', billId);
      const bill = await tx.purchaseBill.findFirst({
        where: { id: billId, restaurantId: actor.restaurantId },
      });

      if (!bill) {
        throw new NotFoundError('Purchase bill not found', 'PURCHASE_BILL_NOT_FOUND');
      }

      await lockRow(tx, 'suppliers', bill.supplierId);
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: bill.supplierId } });

      if (bill.status === PurchaseBillStatus.PAID || toDecimal(bill.outstandingBalance).isZero()) {
        throw new ConflictError('Purchase bill is already fully paid', 'BILL_ALREADY_PAID');
      }

      const amount = toDecimal(input.amount);
      if (amount.greaterThan(bill.outstandingBalance)) {
        throw new ValidationError(
          `Payment amount (${amount.toFixed(2)}) exceeds bill outstanding balance (${bill.outstandingBalance.toFixed(2)})`,
        );
      }

      const newTotalPaid = addDecimal(bill.totalPaid, amount);
      const newBillOutstanding = subtractDecimal(bill.outstandingBalance, amount);
      const newStatus = newBillOutstanding.isZero()
        ? PurchaseBillStatus.PAID
        : PurchaseBillStatus.PARTIAL;
      const newSupplierOutstanding = subtractDecimal(supplier.outstandingBalance, amount);

      const payment = await tx.purchasePayment.create({
        data: {
          purchaseBillId: bill.id,
          supplierId: bill.supplierId,
          amount,
          paymentDate: parseUtcDate(input.paymentDate, 'paymentDate'),
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber ?? null,
          notes: input.notes ?? null,
        },
      });

      await tx.supplier.update({
        where: { id: bill.supplierId },
        data: {
          outstandingBalance: newSupplierOutstanding.isNegative()
            ? toDecimal(0)
            : newSupplierOutstanding,
        },
      });

      const updatedBill = await tx.purchaseBill.update({
        where: { id: bill.id },
        data: {
          totalPaid: newTotalPaid,
          outstandingBalance: newBillOutstanding,
          status: newStatus,
        },
        include: {
          supplier: { select: { id: true, name: true, outstandingBalance: true } },
          payments: { orderBy: { paymentDate: 'asc' } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'PURCHASE_PAYMENT_CREATE',
          entityType: 'PurchasePayment',
          entityId: payment.id,
          requestId: actor.requestId,
          beforeData: {
            totalPaid: bill.totalPaid,
            outstandingBalance: bill.outstandingBalance,
          },
          afterData: {
            payment,
            totalPaid: updatedBill.totalPaid,
            outstandingBalance: updatedBill.outstandingBalance,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updatedBill;
    });
  }

  async recordPurchaseReturn(
    actor: ActorContext,
    billId: string,
    input: RecordPurchaseReturnInput,
  ) {
    return prisma.$transaction(async (tx) => {
      // Lock order (bill -> supplier -> ingredient) is shared by every balance writer.
      await lockRow(tx, 'purchase_bills', billId);
      const bill = await tx.purchaseBill.findFirst({
        where: { id: billId, restaurantId: actor.restaurantId },
      });

      if (!bill) {
        throw new NotFoundError('Purchase bill not found', 'PURCHASE_BILL_NOT_FOUND');
      }

      await lockRow(tx, 'suppliers', bill.supplierId);
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: bill.supplierId } });

      const returnAmount = toDecimal(input.returnAmount);
      if (returnAmount.greaterThan(bill.outstandingBalance)) {
        throw new ValidationError(
          `Return amount (${returnAmount.toFixed(2)}) exceeds bill outstanding balance (${bill.outstandingBalance.toFixed(2)})`,
        );
      }

      const newTotalReturned = addDecimal(bill.totalReturned, returnAmount);
      const newBillOutstanding = subtractDecimal(bill.outstandingBalance, returnAmount);
      const newStatus = newBillOutstanding.isZero()
        ? PurchaseBillStatus.PAID
        : toDecimal(bill.totalPaid).greaterThan(0)
          ? PurchaseBillStatus.PARTIAL
          : PurchaseBillStatus.UNPAID;
      const newSupplierOutstanding = subtractDecimal(supplier.outstandingBalance, returnAmount);

      const createdReturn = await tx.purchaseReturn.create({
        data: {
          purchaseBillId: bill.id,
          supplierId: bill.supplierId,
          ingredientId: input.ingredientId ?? null,
          returnDate: parseUtcDate(input.returnDate, 'returnDate'),
          returnAmount,
          returnQuantity: input.returnQuantity ? toDecimal(input.returnQuantity) : null,
          reason: input.reason,
          notes: input.notes ?? null,
        },
      });

      if (input.ingredientId) {
        await lockRow(tx, 'ingredients', input.ingredientId);
      }
      const ingredient = input.ingredientId
        ? await tx.ingredient.findFirst({
            where: { id: input.ingredientId, restaurantId: actor.restaurantId },
          })
        : null;
      if (input.ingredientId && !ingredient) {
        throw new NotFoundError('Linked ingredient not found', 'INGREDIENT_NOT_FOUND');
      }

      if (ingredient && input.returnQuantity) {
        const inputUnit = input.inputUnit ?? ingredient.baseUnit;
        const convertedQty = convertQuantityUnit(
          input.returnQuantity,
          inputUnit,
          ingredient.baseUnit,
        );
        if (toDecimal(ingredient.currentStock).lessThan(convertedQty)) {
          throw new UnprocessableEntityError(
            `Insufficient stock for purchase return of "${ingredient.name}"`,
            'INSUFFICIENT_STOCK',
          );
        }
        const nextBalance = subtractDecimal(ingredient.currentStock, convertedQty);
        await tx.ingredient.update({
          where: { id: ingredient.id },
          data: { currentStock: nextBalance },
        });
        await tx.stockTransaction.create({
          data: {
            restaurantId: actor.restaurantId,
            ingredientId: ingredient.id,
            transactionType: StockTransactionType.PURCHASE_RETURN_OUT,
            quantityDelta: convertedQty.negated(),
            inputQuantity: toDecimal(input.returnQuantity),
            inputUnit,
            unitCost: ingredient.lastUnitCost,
            balanceAfter: nextBalance,
            transactionDate: parseUtcDate(input.returnDate, 'returnDate'),
            referenceType: 'PurchaseReturn',
            referenceId: createdReturn.id,
            reason: input.reason,
          },
        });
      }

      await tx.supplier.update({
        where: { id: bill.supplierId },
        data: {
          outstandingBalance: newSupplierOutstanding.isNegative()
            ? toDecimal(0)
            : newSupplierOutstanding,
        },
      });

      const updatedBill = await tx.purchaseBill.update({
        where: { id: bill.id },
        data: {
          totalReturned: newTotalReturned,
          outstandingBalance: newBillOutstanding,
          status: newStatus,
        },
        include: {
          supplier: { select: { id: true, name: true, outstandingBalance: true } },
          returns: { orderBy: { returnDate: 'asc' } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'PURCHASE_RETURN_CREATE',
          entityType: 'PurchaseReturn',
          entityId: createdReturn.id,
          requestId: actor.requestId,
          beforeData: {
            totalReturned: bill.totalReturned,
            outstandingBalance: bill.outstandingBalance,
          },
          afterData: {
            returnRecord: createdReturn,
            totalReturned: updatedBill.totalReturned,
            outstandingBalance: updatedBill.outstandingBalance,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updatedBill;
    });
  }

  async getSupplierOutstandingReport(restaurantId: string) {
    const suppliers = await prisma.supplier.findMany({
      where: {
        restaurantId,
        outstandingBalance: { gt: 0 },
      },
      orderBy: { outstandingBalance: 'desc' },
    });

    let totalOutstanding = toDecimal(0);
    for (const s of suppliers) {
      totalOutstanding = addDecimal(totalOutstanding, s.outstandingBalance);
    }

    return {
      supplierCount: suppliers.length,
      totalOutstanding: totalOutstanding.toFixed(2),
      suppliers,
    };
  }
}

export const purchasesService = new PurchasesService();

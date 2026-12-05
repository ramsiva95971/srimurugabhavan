import { FunctionOrderStatus, FunctionPaymentType, type Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../common/errors/app-error';
import type { ActorContext } from '../../common/types/actor';
import { parseUtcDate } from '../../common/utils/date';
import { lockRow } from '../../common/utils/row-lock';
import { addDecimal, subtractDecimal, toDecimal } from '../../common/utils/decimal';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import { auditService } from '../audit/audit.service';
import type {
  CreateFunctionOrderInput,
  FunctionItemInput,
  ListFunctionOrdersQuery,
  RecordFunctionPaymentInput,
  UpdateFunctionOrderInput,
} from './functions.schema';

function computeItemLine(item: FunctionItemInput) {
  const qty = toDecimal(item.quantity);
  const unitPrice =
    item.unitPrice !== undefined && item.unitPrice !== null ? toDecimal(item.unitPrice) : null;
  const lineTotal = unitPrice !== null ? qty.mul(unitPrice).toDecimalPlaces(2) : null;
  return {
    foodItemId: item.foodItemId ?? null,
    itemName: item.itemName,
    quantity: qty,
    unitLabel: item.unitLabel,
    unitPrice,
    lineTotal,
    notes: item.notes ?? null,
  };
}

/**
 * Function items may link to a menu FoodItem. The FK alone would accept another
 * restaurant's food item id, and order detail then returns that record, so every
 * linked id must belong to the caller's restaurant.
 */
async function assertFoodItemsBelongToRestaurant(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  foodItemIds: Array<string | null>,
): Promise<void> {
  const ids = Array.from(new Set(foodItemIds.filter((id): id is string => Boolean(id))));
  if (ids.length === 0) return;
  const found = await tx.foodItem.count({ where: { id: { in: ids }, restaurantId } });
  if (found !== ids.length) {
    throw new NotFoundError('Linked food item not found', 'FOOD_ITEM_NOT_FOUND');
  }
}

export class FunctionsService {
  async createOrder(actor: ActorContext, input: CreateFunctionOrderInput) {
    const itemsData = (input.items ?? []).map(computeItemLine);

    let computedItemsTotal = toDecimal(0);
    for (const item of itemsData) {
      if (item.lineTotal) {
        computedItemsTotal = addDecimal(computedItemsTotal, item.lineTotal);
      }
    }

    const agreedTotal =
      input.agreedTotal !== undefined ? toDecimal(input.agreedTotal) : computedItemsTotal;

    if (agreedTotal.isNegative()) {
      throw new ValidationError('Agreed total cannot be negative');
    }

    const advanceAmount =
      input.advanceAmount !== undefined ? toDecimal(input.advanceAmount) : toDecimal(0);
    if (advanceAmount.isNegative()) {
      throw new ValidationError('Advance amount cannot be negative');
    }

    const outstandingBalance = agreedTotal.greaterThan(advanceAmount)
      ? subtractDecimal(agreedTotal, advanceAmount)
      : toDecimal(0);
    const hasAdvance = advanceAmount.greaterThan(0);

    return prisma.$transaction(async (tx) => {
      await assertFoodItemsBelongToRestaurant(
        tx,
        actor.restaurantId,
        itemsData.map((item) => item.foodItemId),
      );

      const created = await tx.functionOrder.create({
        data: {
          restaurantId: actor.restaurantId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          eventType: input.eventType,
          customEventType: input.customEventType ?? null,
          eventDate: parseUtcDate(input.eventDate, 'eventDate'),
          eventLocation: input.eventLocation,
          guestCount: input.guestCount,
          agreedTotal,
          totalPaid: advanceAmount,
          outstandingBalance,
          status: hasAdvance ? FunctionOrderStatus.CONFIRMED : FunctionOrderStatus.INQUIRY,
          notes: input.notes ?? null,
          ...(itemsData.length > 0 ? { items: { create: itemsData } } : {}),
          ...(hasAdvance
            ? {
                payments: {
                  create: {
                    paymentType: FunctionPaymentType.ADVANCE,
                    amount: advanceAmount,
                    paymentDate: new Date(),
                    paymentMethod: input.advancePaymentMethod ?? 'CASH',
                    notes: 'Initial advance at booking',
                  },
                },
              }
            : {}),
        },
        include: {
          items: true,
          payments: true,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FUNCTION_ORDER_CREATE',
          entityType: 'FunctionOrder',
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

  async listOrders(restaurantId: string, query: ListFunctionOrdersQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);

    const where: Prisma.FunctionOrderWhereInput = {
      restaurantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.fromDate || query.toDate
        ? {
            eventDate: {
              ...(query.fromDate ? { gte: parseUtcDate(query.fromDate, 'fromDate') } : {}),
              ...(query.toDate ? { lte: parseUtcDate(query.toDate, 'toDate') } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { customerName: { contains: query.search, mode: 'insensitive' } },
              { customerPhone: { contains: query.search, mode: 'insensitive' } },
              { eventLocation: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.functionOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { eventDate: 'asc' },
        include: { _count: { select: { items: true, payments: true } } },
      }),
      prisma.functionOrder.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getOrderById(restaurantId: string, id: string) {
    const order = await prisma.functionOrder.findFirst({
      where: { id, restaurantId },
      include: {
        items: { include: { foodItem: true }, orderBy: { createdAt: 'asc' } },
        payments: { orderBy: { paymentDate: 'asc' } },
      },
    });

    if (!order) {
      throw new NotFoundError('Function order not found', 'FUNCTION_ORDER_NOT_FOUND');
    }

    return order;
  }

  async updateOrder(actor: ActorContext, id: string, input: UpdateFunctionOrderInput) {
    return prisma.$transaction(async (tx) => {
      // Lock before reading totalPaid so a concurrent payment cannot be overwritten
      // when outstandingBalance is recomputed from agreedTotal.
      await lockRow(tx, 'function_orders', id);
      const existing = await tx.functionOrder.findFirst({
        where: { id, restaurantId: actor.restaurantId },
      });

      if (!existing) {
        throw new NotFoundError('Function order not found', 'FUNCTION_ORDER_NOT_FOUND');
      }

      let nextAgreedTotal = toDecimal(existing.agreedTotal);
      let nextOutstanding = toDecimal(existing.outstandingBalance);

      if (input.agreedTotal !== undefined) {
        nextAgreedTotal = toDecimal(input.agreedTotal);
        if (nextAgreedTotal.lessThan(existing.totalPaid)) {
          throw new ValidationError(
            `Agreed total (${nextAgreedTotal.toFixed(2)}) cannot be less than already paid amount (${existing.totalPaid.toFixed(2)})`,
          );
        }
        nextOutstanding = subtractDecimal(nextAgreedTotal, existing.totalPaid);
      }

      const updated = await tx.functionOrder.update({
        where: { id: existing.id },
        data: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.eventDate !== undefined
            ? { eventDate: parseUtcDate(input.eventDate, 'eventDate') }
            : {}),
          ...(input.eventLocation !== undefined ? { eventLocation: input.eventLocation } : {}),
          ...(input.guestCount !== undefined ? { guestCount: input.guestCount } : {}),
          ...(input.agreedTotal !== undefined
            ? { agreedTotal: nextAgreedTotal, outstandingBalance: nextOutstanding }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: { items: true, payments: true },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FUNCTION_ORDER_UPDATE',
          entityType: 'FunctionOrder',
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

  async addOrderItem(actor: ActorContext, orderId: string, input: FunctionItemInput) {
    const order = await prisma.functionOrder.findFirst({
      where: { id: orderId, restaurantId: actor.restaurantId },
    });

    if (!order) {
      throw new NotFoundError('Function order not found', 'FUNCTION_ORDER_NOT_FOUND');
    }

    if (order.status === FunctionOrderStatus.CANCELLED) {
      throw new UnprocessableEntityError(
        'Cannot add items to a cancelled function order',
        'ORDER_CANCELLED',
      );
    }

    const line = computeItemLine(input);

    return prisma.$transaction(async (tx) => {
      await assertFoodItemsBelongToRestaurant(tx, actor.restaurantId, [line.foodItemId]);

      const item = await tx.functionItem.create({
        data: {
          functionOrderId: order.id,
          ...line,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FUNCTION_ITEM_ADD',
          entityType: 'FunctionItem',
          entityId: item.id,
          requestId: actor.requestId,
          afterData: item,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return item;
    });
  }

  async recordPayment(actor: ActorContext, orderId: string, input: RecordFunctionPaymentInput) {
    return prisma.$transaction(async (tx) => {
      await lockRow(tx, 'function_orders', orderId);
      const order = await tx.functionOrder.findFirst({
        where: { id: orderId, restaurantId: actor.restaurantId },
      });

      if (!order) {
        throw new NotFoundError('Function order not found', 'FUNCTION_ORDER_NOT_FOUND');
      }

      if (order.status === FunctionOrderStatus.CANCELLED) {
        throw new UnprocessableEntityError(
          'Cannot record payment on a cancelled function order',
          'ORDER_CANCELLED',
        );
      }

      if (toDecimal(order.outstandingBalance).isZero()) {
        throw new ConflictError(
          'Function order balance is already fully settled',
          'ORDER_ALREADY_PAID',
        );
      }

      const amount = toDecimal(input.amount);
      if (amount.greaterThan(order.outstandingBalance)) {
        throw new ValidationError(
          `Payment amount (${amount.toFixed(2)}) exceeds outstanding balance (${order.outstandingBalance.toFixed(2)})`,
        );
      }

      const newTotalPaid = addDecimal(order.totalPaid, amount);
      const newOutstanding = subtractDecimal(order.outstandingBalance, amount);

      const payment = await tx.functionPayment.create({
        data: {
          functionOrderId: order.id,
          amount,
          paymentType: input.paymentType,
          paymentDate: parseUtcDate(input.paymentDate, 'paymentDate'),
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber ?? null,
          notes: input.notes ?? null,
        },
      });

      const updatedOrder = await tx.functionOrder.update({
        where: { id: order.id },
        data: {
          totalPaid: newTotalPaid,
          outstandingBalance: newOutstanding,
        },
        include: {
          items: true,
          payments: { orderBy: { paymentDate: 'asc' } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FUNCTION_PAYMENT_CREATE',
          entityType: 'FunctionPayment',
          entityId: payment.id,
          requestId: actor.requestId,
          beforeData: {
            totalPaid: order.totalPaid,
            outstandingBalance: order.outstandingBalance,
          },
          afterData: {
            payment,
            totalPaid: updatedOrder.totalPaid,
            outstandingBalance: updatedOrder.outstandingBalance,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updatedOrder;
    });
  }

  async deleteOrder(actor: ActorContext, orderId: string) {
    return prisma.$transaction(async (tx) => {
      await lockRow(tx, 'function_orders', orderId);
      const existing = await tx.functionOrder.findFirst({
        where: { id: orderId, restaurantId: actor.restaurantId },
        include: { items: true, _count: { select: { payments: true } } },
      });

      if (!existing) {
        throw new NotFoundError('Function order not found', 'FUNCTION_ORDER_NOT_FOUND');
      }

      // Payments are append-only money records (business rule §4). Deleting the order
      // would erase a customer's advance with no trace, so such orders must be cancelled.
      if (existing._count.payments > 0) {
        throw new ConflictError(
          'This order has recorded payments and cannot be deleted. Mark it as Cancelled instead.',
          'ORDER_HAS_PAYMENTS',
        );
      }

      await tx.functionItem.deleteMany({ where: { functionOrderId: orderId } });
      await tx.functionOrder.delete({ where: { id: orderId } });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FUNCTION_ORDER_DELETE',
          entityType: 'FunctionOrder',
          entityId: orderId,
          requestId: actor.requestId,
          beforeData: existing,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { id: orderId, deleted: true };
    });
  }
}

export const functionsService = new FunctionsService();

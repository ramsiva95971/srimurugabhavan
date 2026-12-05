import { type Prisma, RecipeConsumptionBasis, StockTransactionType } from '@prisma/client';
import { prisma } from '../../database/prisma';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../common/errors/app-error';
import type { ActorContext } from '../../common/types/actor';
import { parseUtcDate } from '../../common/utils/date';
import { lockRow } from '../../common/utils/row-lock';
import { addDecimal, subtractDecimal, toDecimal } from '../../common/utils/decimal';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import { auditService } from '../audit/audit.service';
import type {
  AdjustStockInput,
  ConsumptionReportQuery,
  CreateIngredientInput,
  ListIngredientsQuery,
  ListStockTransactionsQuery,
  RecordConsumptionInput,
  RecordOpeningStockInput,
  RecordWastageInput,
  UpsertRecipeItemInput,
} from './inventory.schema';
import { convertQuantityUnit } from './unit-conversion';

export class InventoryService {
  async createIngredient(actor: ActorContext, input: CreateIngredientInput) {
    const existing = await prisma.ingredient.findUnique({
      where: {
        restaurantId_name: {
          restaurantId: actor.restaurantId,
          name: input.name,
        },
      },
    });

    if (existing) {
      throw new ConflictError(`Ingredient "${input.name}" already exists`, 'DUPLICATE_INGREDIENT');
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.ingredient.create({
        data: {
          restaurantId: actor.restaurantId,
          name: input.name,
          tamilName: input.tamilName ?? null,
          baseUnit: input.baseUnit,
          customUnitName: input.baseUnit === 'CUSTOM' ? (input.customUnitName ?? null) : null,
          reorderLevel: toDecimal(input.reorderLevel),
          lastUnitCost: toDecimal(input.lastUnitCost),
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'INGREDIENT_CREATE',
          entityType: 'Ingredient',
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

  async listIngredients(restaurantId: string, query: ListIngredientsQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);
    const where: Prisma.IngredientWhereInput = {
      restaurantId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { tamilName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      // Filter in the database so pagination and totals reflect low-stock items only.
      ...(query.lowStockOnly
        ? { currentStock: { lte: prisma.ingredient.fields.reorderLevel } }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.ingredient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
      }),
      prisma.ingredient.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async recordOpeningStock(actor: ActorContext, input: RecordOpeningStockInput) {
    return prisma.$transaction(async (tx) => {
      await lockRow(tx, 'ingredients', input.ingredientId);
      const ingredient = await tx.ingredient.findFirst({
        where: { id: input.ingredientId, restaurantId: actor.restaurantId },
      });

      if (!ingredient) {
        throw new NotFoundError('Ingredient not found', 'INGREDIENT_NOT_FOUND');
      }

      const inputUnit = input.unit ?? ingredient.baseUnit;
      const convertedDelta = convertQuantityUnit(input.quantity, inputUnit, ingredient.baseUnit);
      const nextBalance = addDecimal(ingredient.currentStock, convertedDelta);
      const nextUnitCost =
        input.unitCost !== undefined ? toDecimal(input.unitCost) : ingredient.lastUnitCost;

      const updated = await tx.ingredient.update({
        where: { id: ingredient.id },
        data: {
          currentStock: nextBalance,
          lastUnitCost: nextUnitCost,
        },
      });

      const txn = await tx.stockTransaction.create({
        data: {
          restaurantId: actor.restaurantId,
          ingredientId: ingredient.id,
          transactionType: StockTransactionType.OPENING_STOCK,
          quantityDelta: convertedDelta,
          inputQuantity: toDecimal(input.quantity),
          inputUnit,
          unitCost: nextUnitCost,
          balanceAfter: nextBalance,
          transactionDate: parseUtcDate(input.transactionDate, 'transactionDate'),
          reason: 'Opening stock entry',
          notes: input.notes ?? null,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'STOCK_OPENING_RECORD',
          entityType: 'StockTransaction',
          entityId: txn.id,
          requestId: actor.requestId,
          beforeData: { currentStock: ingredient.currentStock },
          afterData: { currentStock: updated.currentStock, transaction: txn },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { ingredient: updated, transaction: txn };
    });
  }

  private async recordOutflow(
    actor: ActorContext,
    params: {
      ingredientId: string;
      quantity: string;
      unit?: CreateIngredientInput['baseUnit'];
      transactionDate: string;
      transactionType: StockTransactionType;
      reason: string | null;
      notes: string | null;
      auditAction: string;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      await lockRow(tx, 'ingredients', params.ingredientId);
      const ingredient = await tx.ingredient.findFirst({
        where: { id: params.ingredientId, restaurantId: actor.restaurantId },
      });

      if (!ingredient) {
        throw new NotFoundError('Ingredient not found', 'INGREDIENT_NOT_FOUND');
      }

      const inputUnit = params.unit ?? ingredient.baseUnit;
      const convertedQty = convertQuantityUnit(params.quantity, inputUnit, ingredient.baseUnit);

      if (toDecimal(ingredient.currentStock).lessThan(convertedQty)) {
        throw new UnprocessableEntityError(
          `Insufficient stock for "${ingredient.name}". Available: ${ingredient.currentStock.toFixed(3)} ${ingredient.baseUnit}, requested: ${convertedQty.toFixed(3)} ${ingredient.baseUnit}`,
          'INSUFFICIENT_STOCK',
        );
      }

      const nextBalance = subtractDecimal(ingredient.currentStock, convertedQty);
      const quantityDelta = convertedQty.negated();

      const updated = await tx.ingredient.update({
        where: { id: ingredient.id },
        data: { currentStock: nextBalance },
      });

      const txn = await tx.stockTransaction.create({
        data: {
          restaurantId: actor.restaurantId,
          ingredientId: ingredient.id,
          transactionType: params.transactionType,
          quantityDelta,
          inputQuantity: toDecimal(params.quantity),
          inputUnit,
          unitCost: ingredient.lastUnitCost,
          balanceAfter: nextBalance,
          transactionDate: parseUtcDate(params.transactionDate, 'transactionDate'),
          reason: params.reason,
          notes: params.notes,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: params.auditAction,
          entityType: 'StockTransaction',
          entityId: txn.id,
          requestId: actor.requestId,
          beforeData: { currentStock: ingredient.currentStock },
          afterData: { currentStock: updated.currentStock, transaction: txn },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { ingredient: updated, transaction: txn };
    });
  }

  async recordConsumption(actor: ActorContext, input: RecordConsumptionInput) {
    return this.recordOutflow(actor, {
      ingredientId: input.ingredientId,
      quantity: input.quantity,
      unit: input.unit,
      transactionDate: input.transactionDate,
      transactionType: StockTransactionType.CONSUMPTION_OUT,
      reason: input.reason ?? 'Kitchen consumption',
      notes: input.notes ?? null,
      auditAction: 'STOCK_CONSUMPTION_RECORD',
    });
  }

  async recordWastage(actor: ActorContext, input: RecordWastageInput) {
    return this.recordOutflow(actor, {
      ingredientId: input.ingredientId,
      quantity: input.quantity,
      unit: input.unit,
      transactionDate: input.transactionDate,
      transactionType: StockTransactionType.WASTAGE_OUT,
      reason: input.reason,
      notes: input.notes ?? null,
      auditAction: 'STOCK_WASTAGE_RECORD',
    });
  }

  async adjustStock(actor: ActorContext, input: AdjustStockInput) {
    return prisma.$transaction(async (tx) => {
      await lockRow(tx, 'ingredients', input.ingredientId);
      const ingredient = await tx.ingredient.findFirst({
        where: { id: input.ingredientId, restaurantId: actor.restaurantId },
      });

      if (!ingredient) {
        throw new NotFoundError('Ingredient not found', 'INGREDIENT_NOT_FOUND');
      }

      const inputUnit = input.unit ?? ingredient.baseUnit;
      const convertedDelta = convertQuantityUnit(
        input.quantityDelta,
        inputUnit,
        ingredient.baseUnit,
      );
      const nextBalance = addDecimal(ingredient.currentStock, convertedDelta);

      if (nextBalance.isNegative() && !input.allowNegative) {
        throw new UnprocessableEntityError(
          `Adjustment would result in negative stock (${nextBalance.toFixed(3)}) for "${ingredient.name}"`,
          'INSUFFICIENT_STOCK',
        );
      }

      const updated = await tx.ingredient.update({
        where: { id: ingredient.id },
        data: { currentStock: nextBalance },
      });

      const txn = await tx.stockTransaction.create({
        data: {
          restaurantId: actor.restaurantId,
          ingredientId: ingredient.id,
          transactionType: StockTransactionType.ADJUSTMENT,
          quantityDelta: convertedDelta,
          inputQuantity: toDecimal(input.quantityDelta),
          inputUnit,
          unitCost: ingredient.lastUnitCost,
          balanceAfter: nextBalance,
          transactionDate: parseUtcDate(input.transactionDate, 'transactionDate'),
          reason: input.reason,
          notes: input.notes ?? null,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'STOCK_ADJUSTMENT',
          entityType: 'StockTransaction',
          entityId: txn.id,
          requestId: actor.requestId,
          beforeData: { currentStock: ingredient.currentStock },
          afterData: { currentStock: updated.currentStock, transaction: txn },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { ingredient: updated, transaction: txn };
    });
  }

  async upsertRecipeItem(actor: ActorContext, input: UpsertRecipeItemInput) {
    const [foodItem, ingredient] = await Promise.all([
      prisma.foodItem.findFirst({
        where: { id: input.foodItemId, restaurantId: actor.restaurantId },
      }),
      prisma.ingredient.findFirst({
        where: { id: input.ingredientId, restaurantId: actor.restaurantId },
      }),
    ]);

    if (!foodItem) throw new NotFoundError('Food item not found', 'FOOD_ITEM_NOT_FOUND');
    if (!ingredient) throw new NotFoundError('Ingredient not found', 'INGREDIENT_NOT_FOUND');

    // Validate unit compatibility against ingredient.baseUnit
    convertQuantityUnit(input.quantityPerFoodUnit, input.unitType, ingredient.baseUnit);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.foodRecipeItem.findUnique({
        where: {
          foodItemId_ingredientId: {
            foodItemId: foodItem.id,
            ingredientId: ingredient.id,
          },
        },
      });

      const saved = await tx.foodRecipeItem.upsert({
        where: {
          foodItemId_ingredientId: {
            foodItemId: foodItem.id,
            ingredientId: ingredient.id,
          },
        },
        update: {
          quantityPerFoodUnit: toDecimal(input.quantityPerFoodUnit),
          unitType: input.unitType,
          consumptionBasis: input.consumptionBasis,
          version: existing ? existing.version + 1 : 1,
          notes: input.notes ?? null,
        },
        create: {
          foodItemId: foodItem.id,
          ingredientId: ingredient.id,
          quantityPerFoodUnit: toDecimal(input.quantityPerFoodUnit),
          unitType: input.unitType,
          consumptionBasis: input.consumptionBasis,
          version: 1,
          notes: input.notes ?? null,
        },
        include: {
          foodItem: { select: { id: true, tamilName: true, englishName: true } },
          ingredient: { select: { id: true, name: true, baseUnit: true } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: existing ? 'RECIPE_ITEM_UPDATE' : 'RECIPE_ITEM_CREATE',
          entityType: 'FoodRecipeItem',
          entityId: saved.id,
          requestId: actor.requestId,
          beforeData: existing,
          afterData: saved,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return saved;
    });
  }

  async getConsumptionReport(restaurantId: string, query: ConsumptionReportQuery) {
    const dateFilter =
      query.fromDate || query.toDate
        ? {
            ...(query.fromDate ? { gte: parseUtcDate(query.fromDate, 'fromDate') } : {}),
            ...(query.toDate ? { lte: parseUtcDate(query.toDate, 'toDate') } : {}),
          }
        : undefined;

    const [txns, closedSessions, ingredients] = await Promise.all([
      prisma.stockTransaction.findMany({
        where: {
          restaurantId,
          transactionType: StockTransactionType.CONSUMPTION_OUT,
          ...(dateFilter ? { transactionDate: dateFilter } : {}),
        },
        include: {
          ingredient: { select: { id: true, name: true, baseUnit: true, customUnitName: true } },
        },
        orderBy: { transactionDate: 'desc' },
      }),
      prisma.mealSession.findMany({
        where: {
          restaurantId,
          status: 'CLOSED',
          ...(dateFilter ? { businessDate: dateFilter } : {}),
        },
        include: {
          mealType: true,
          entries: {
            include: {
              foodItem: {
                include: {
                  recipeItems: {
                    include: { ingredient: true },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.ingredient.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    // 1. Consumption by Day
    const byDayMap = new Map<
      string,
      {
        date: string;
        ingredientId: string;
        ingredientName: string;
        baseUnit: string;
        quantity: Prisma.Decimal;
      }
    >();
    const actualByIngredient = new Map<string, Prisma.Decimal>();

    for (const t of txns) {
      const absQty = toDecimal(t.quantityDelta).abs();
      actualByIngredient.set(
        t.ingredientId,
        addDecimal(actualByIngredient.get(t.ingredientId) ?? 0, absQty),
      );
      const dateStr = t.transactionDate.toISOString().slice(0, 10);
      const key = `${dateStr}:${t.ingredientId}`;
      const existing = byDayMap.get(key);
      if (!existing) {
        byDayMap.set(key, {
          date: dateStr,
          ingredientId: t.ingredientId,
          ingredientName: t.ingredient.name,
          baseUnit: t.ingredient.baseUnit,
          quantity: absQty,
        });
      } else {
        existing.quantity = addDecimal(existing.quantity, absQty);
      }
    }

    // 2. Consumption by Meal & Food-item-wise usage + Expected vs Actual
    const byMealMap = new Map<
      string,
      {
        mealCode: string;
        mealName: string;
        ingredientId: string;
        ingredientName: string;
        baseUnit: string;
        quantity: Prisma.Decimal;
      }
    >();
    const byFoodMap = new Map<
      string,
      {
        foodItemId: string;
        tamilName: string;
        ingredientId: string;
        ingredientName: string;
        baseUnit: string;
        quantity: Prisma.Decimal;
      }
    >();
    const expectedByIngredient = new Map<string, Prisma.Decimal>();

    for (const session of closedSessions) {
      for (const entry of session.entries) {
        for (const recipe of entry.foodItem.recipeItems) {
          const basisQty =
            recipe.consumptionBasis === RecipeConsumptionBasis.SOLD
              ? toDecimal(entry.soldQty)
              : toDecimal(entry.cookedQty);
          if (basisQty.lessThanOrEqualTo(0)) continue;

          const rawQty = basisQty.mul(recipe.quantityPerFoodUnit).toDecimalPlaces(3);
          const converted = convertQuantityUnit(
            rawQty,
            recipe.unitType,
            recipe.ingredient.baseUnit,
          );

          expectedByIngredient.set(
            recipe.ingredientId,
            addDecimal(expectedByIngredient.get(recipe.ingredientId) ?? 0, converted),
          );

          const mealKey = `${session.mealType.code}:${recipe.ingredientId}`;
          const mBucket = byMealMap.get(mealKey);
          if (!mBucket) {
            byMealMap.set(mealKey, {
              mealCode: session.mealType.code,
              mealName: session.mealType.name,
              ingredientId: recipe.ingredientId,
              ingredientName: recipe.ingredient.name,
              baseUnit: recipe.ingredient.baseUnit,
              quantity: converted,
            });
          } else {
            mBucket.quantity = addDecimal(mBucket.quantity, converted);
          }

          const foodKey = `${entry.foodItemId}:${recipe.ingredientId}`;
          const fBucket = byFoodMap.get(foodKey);
          if (!fBucket) {
            byFoodMap.set(foodKey, {
              foodItemId: entry.foodItemId,
              tamilName: entry.foodItem.tamilName,
              ingredientId: recipe.ingredientId,
              ingredientName: recipe.ingredient.name,
              baseUnit: recipe.ingredient.baseUnit,
              quantity: converted,
            });
          } else {
            fBucket.quantity = addDecimal(fBucket.quantity, converted);
          }
        }
      }
    }

    const expectedVsActual = ingredients.map((ing) => {
      const expected = expectedByIngredient.get(ing.id) ?? toDecimal(0);
      const actual = actualByIngredient.get(ing.id) ?? toDecimal(0);
      const variance = subtractDecimal(actual, expected);
      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        baseUnit: ing.baseUnit,
        expectedQty: expected.toFixed(3),
        actualQty: actual.toFixed(3),
        varianceQty: variance.toFixed(3),
      };
    });

    const stockShortageWarnings = ingredients
      .filter((ing) => toDecimal(ing.currentStock).lessThanOrEqualTo(ing.reorderLevel))
      .map((ing) => ({
        ingredientId: ing.id,
        name: ing.name,
        baseUnit: ing.baseUnit,
        currentStock: ing.currentStock.toFixed(3),
        reorderLevel: ing.reorderLevel.toFixed(3),
      }));

    return {
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      byDay: Array.from(byDayMap.values()).map((d) => ({ ...d, quantity: d.quantity.toFixed(3) })),
      byMeal: Array.from(byMealMap.values()).map((m) => ({
        ...m,
        quantity: m.quantity.toFixed(3),
      })),
      byFoodItem: Array.from(byFoodMap.values()).map((f) => ({
        ...f,
        quantity: f.quantity.toFixed(3),
      })),
      expectedVsActual,
      stockShortageWarnings,
    };
  }

  async listRecipes(restaurantId: string) {
    return prisma.foodRecipeItem.findMany({
      where: { foodItem: { restaurantId } },
      include: {
        foodItem: { select: { id: true, tamilName: true, englishName: true } },
        ingredient: {
          select: { id: true, name: true, baseUnit: true, currentStock: true, reorderLevel: true },
        },
      },
      orderBy: [{ foodItem: { tamilName: 'asc' } }, { ingredient: { name: 'asc' } }],
    });
  }

  async deleteRecipeItem(actor: ActorContext, id: string) {
    const existing = await prisma.foodRecipeItem.findFirst({
      where: { id, foodItem: { restaurantId: actor.restaurantId } },
    });

    if (!existing) {
      throw new NotFoundError('Recipe item not found', 'RECIPE_ITEM_NOT_FOUND');
    }

    return prisma.$transaction(async (tx) => {
      await tx.foodRecipeItem.delete({ where: { id: existing.id } });
      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'RECIPE_ITEM_DELETE',
          entityType: 'FoodRecipeItem',
          entityId: existing.id,
          requestId: actor.requestId,
          beforeData: existing,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
      return { deleted: true, id: existing.id };
    });
  }

  async listStockTransactions(restaurantId: string, query: ListStockTransactionsQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);
    const where: Prisma.StockTransactionWhereInput = {
      restaurantId,
      ...(query.ingredientId ? { ingredientId: query.ingredientId } : {}),
      ...(query.transactionType ? { transactionType: query.transactionType } : {}),
      ...(query.fromDate || query.toDate
        ? {
            transactionDate: {
              ...(query.fromDate ? { gte: parseUtcDate(query.fromDate, 'fromDate') } : {}),
              ...(query.toDate ? { lte: parseUtcDate(query.toDate, 'toDate') } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.stockTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          ingredient: { select: { id: true, name: true, baseUnit: true, customUnitName: true } },
        },
      }),
      prisma.stockTransaction.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getStockDashboard(restaurantId: string) {
    const [ingredients, transactions] = await Promise.all([
      prisma.ingredient.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.stockTransaction.findMany({
        where: { restaurantId },
      }),
    ]);

    const aggByIngredient = new Map<
      string,
      {
        openingQty: Prisma.Decimal;
        purchasedQty: Prisma.Decimal;
        returnedQty: Prisma.Decimal;
        consumedQty: Prisma.Decimal;
        wastageQty: Prisma.Decimal;
      }
    >();

    for (const t of transactions) {
      let bucket = aggByIngredient.get(t.ingredientId);
      if (!bucket) {
        bucket = {
          openingQty: toDecimal(0),
          purchasedQty: toDecimal(0),
          returnedQty: toDecimal(0),
          consumedQty: toDecimal(0),
          wastageQty: toDecimal(0),
        };
        aggByIngredient.set(t.ingredientId, bucket);
      }

      const absDelta = toDecimal(t.quantityDelta).abs();
      if (t.transactionType === StockTransactionType.OPENING_STOCK) {
        bucket.openingQty = addDecimal(bucket.openingQty, t.quantityDelta);
      } else if (t.transactionType === StockTransactionType.PURCHASE_IN) {
        bucket.purchasedQty = addDecimal(bucket.purchasedQty, t.quantityDelta);
      } else if (t.transactionType === StockTransactionType.PURCHASE_RETURN_OUT) {
        bucket.returnedQty = addDecimal(bucket.returnedQty, absDelta);
      } else if (t.transactionType === StockTransactionType.CONSUMPTION_OUT) {
        bucket.consumedQty = addDecimal(bucket.consumedQty, absDelta);
      } else if (t.transactionType === StockTransactionType.WASTAGE_OUT) {
        bucket.wastageQty = addDecimal(bucket.wastageQty, absDelta);
      }
    }

    let totalValuation = toDecimal(0);
    let lowStockCount = 0;

    const items = ingredients.map((ing) => {
      const agg = aggByIngredient.get(ing.id);
      const valuation = toDecimal(ing.currentStock)
        .mul(toDecimal(ing.lastUnitCost))
        .toDecimalPlaces(2);
      totalValuation = addDecimal(totalValuation, valuation);

      const isLowStock = toDecimal(ing.currentStock).lessThanOrEqualTo(ing.reorderLevel);
      if (isLowStock) lowStockCount += 1;

      return {
        id: ing.id,
        name: ing.name,
        tamilName: ing.tamilName,
        baseUnit: ing.baseUnit,
        customUnitName: ing.customUnitName,
        openingQty: (agg?.openingQty ?? toDecimal(0)).toFixed(3),
        purchasedQty: (agg?.purchasedQty ?? toDecimal(0)).toFixed(3),
        returnedQty: (agg?.returnedQty ?? toDecimal(0)).toFixed(3),
        consumedQty: (agg?.consumedQty ?? toDecimal(0)).toFixed(3),
        wastageQty: (agg?.wastageQty ?? toDecimal(0)).toFixed(3),
        currentStock: ing.currentStock.toFixed(3),
        reorderLevel: ing.reorderLevel.toFixed(3),
        lastUnitCost: ing.lastUnitCost.toFixed(2),
        stockValuation: valuation.toFixed(2),
        isLowStock,
      };
    });

    return {
      ingredientCount: items.length,
      lowStockCount,
      totalValuation: totalValuation.toFixed(2),
      items,
    };
  }
}

export const inventoryService = new InventoryService();

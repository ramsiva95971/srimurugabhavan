import {
  MealSessionStatus,
  type Prisma,
  RecipeConsumptionBasis,
  StockTransactionType,
  UnitType,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../common/errors/app-error';
import {
  addDecimal,
  calculateSoldQuantity,
  subtractDecimal,
  toDecimal,
} from '../../common/utils/decimal';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import { parseUtcDate } from '../../common/utils/date';
import { lockRow, lockRows } from '../../common/utils/row-lock';
import { auditService } from '../audit/audit.service';
import { convertQuantityUnit } from '../inventory/unit-conversion';
import type {
  CloseSessionInput,
  CreateFoodEntryInput,
  CreateFoodItemInput,
  CreateMealSessionInput,
  ListFoodItemsQuery,
  ListMealSessionsQuery,
  ReopenSessionInput,
  UpdateFoodEntryInput,
  UpdateFoodItemInput,
  UpdateFoodItemUnitInput,
} from './food.schema';

export interface ActorContext {
  ownerId: string;
  email: string;
  restaurantId: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

function parseBusinessDate(dateStr: string): Date {
  return parseUtcDate(dateStr, 'businessDate');
}

/**
 * Re-reads a meal session under a row lock inside the transaction. Status checks made
 * before the transaction can go stale: an entry save racing a close would otherwise
 * commit into a CLOSED session after stock was already deducted.
 */
async function lockSessionStatus(tx: Prisma.TransactionClient, sessionId: string) {
  await lockRow(tx, 'meal_sessions', sessionId);
  return tx.mealSession.findUniqueOrThrow({
    where: { id: sessionId },
    select: { status: true, closeSequence: true },
  });
}

/**
 * Validates food entry quantities and computes soldQty using Prisma.Decimal.
 * Throws ValidationError if any domain constraint is violated.
 */
export function validateAndComputeQuantities(
  cookedInput: Prisma.Decimal | string | number,
  remainingInput: Prisma.Decimal | string | number,
  wastageInput: Prisma.Decimal | string | number = 0,
): {
  cookedQty: Prisma.Decimal;
  remainingQty: Prisma.Decimal;
  wastageQty: Prisma.Decimal;
  soldQty: Prisma.Decimal;
} {
  const cookedQty = toDecimal(cookedInput);
  const remainingQty = toDecimal(remainingInput);
  const wastageQty = toDecimal(wastageInput);

  if (cookedQty.isNegative()) {
    throw new ValidationError('Cooked quantity cannot be negative');
  }
  if (remainingQty.isNegative()) {
    throw new ValidationError('Remaining quantity cannot be negative');
  }
  if (wastageQty.isNegative()) {
    throw new ValidationError('Wastage quantity cannot be negative');
  }
  if (remainingQty.greaterThan(cookedQty)) {
    throw new ValidationError('Remaining quantity cannot exceed cooked quantity');
  }

  const remainingPlusWastage = remainingQty.plus(wastageQty);
  if (remainingPlusWastage.greaterThan(cookedQty)) {
    throw new ValidationError('Remaining plus wastage quantity cannot exceed cooked quantity');
  }

  const soldQty = calculateSoldQuantity(cookedQty, remainingQty, wastageQty);
  if (soldQty.isNegative()) {
    throw new ValidationError('Calculated sold quantity cannot be negative');
  }

  return { cookedQty, remainingQty, wastageQty, soldQty };
}

export class FoodService {
  async listMealTypes(restaurantId: string) {
    return prisma.mealType.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        foodAssignments: {
          where: {
            isActive: true,
            foodItem: { restaurantId, isActive: true },
          },
          orderBy: { sortOrder: 'asc' },
          include: {
            foodItem: true,
          },
        },
      },
    });
  }

  async listFoodItems(restaurantId: string, query: ListFoodItemsQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);

    const where: Prisma.FoodItemWhereInput = {
      restaurantId,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.unitConfigured === true ? { unitType: { not: null } } : {}),
      ...(query.unitConfigured === false ? { unitType: null } : {}),
      ...(query.search
        ? {
            OR: [
              { tamilName: { contains: query.search, mode: 'insensitive' } },
              { englishName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.mealCode
        ? {
            mealAssignments: {
              some: {
                isActive: true,
                mealType: { code: query.mealCode },
              },
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.foodItem.findMany({
        where,
        skip,
        take: limit,
        orderBy: { tamilName: 'asc' },
        include: {
          mealAssignments: {
            where: { isActive: true },
            include: { mealType: true },
          },
        },
      }),
      prisma.foodItem.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getFoodItemById(restaurantId: string, id: string) {
    const item = await prisma.foodItem.findFirst({
      where: { id, restaurantId },
      include: {
        mealAssignments: {
          include: { mealType: true },
          orderBy: { mealType: { sortOrder: 'asc' } },
        },
      },
    });

    if (!item) {
      throw new NotFoundError('Food item not found', 'FOOD_ITEM_NOT_FOUND');
    }

    return item;
  }

  async createFoodItem(actor: ActorContext, input: CreateFoodItemInput) {
    const mealTypes = await prisma.mealType.findMany({
      where: { code: { in: input.mealCodes } },
    });

    if (mealTypes.length !== new Set(input.mealCodes).size) {
      throw new ValidationError('One or more mealCodes are invalid');
    }

    const customUnitName =
      input.unitType === UnitType.CUSTOM ? (input.customUnitName?.trim() ?? null) : null;

    return prisma.$transaction(async (tx) => {
      const created = await tx.foodItem.create({
        data: {
          restaurantId: actor.restaurantId,
          tamilName: input.tamilName,
          englishName: input.englishName ?? null,
          unitType: input.unitType ?? null,
          customUnitName,
          mealAssignments: {
            create: mealTypes.map((mt, idx) => ({
              mealTypeId: mt.id,
              sortOrder: idx + 1,
            })),
          },
        },
        include: {
          mealAssignments: {
            include: { mealType: true },
          },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FOOD_ITEM_CREATE',
          entityType: 'FoodItem',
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

  async updateFoodItem(actor: ActorContext, id: string, input: UpdateFoodItemInput) {
    const existing = await prisma.foodItem.findFirst({
      where: { id, restaurantId: actor.restaurantId },
      include: { mealAssignments: { include: { mealType: true } } },
    });

    if (!existing) {
      throw new NotFoundError('Food item not found', 'FOOD_ITEM_NOT_FOUND');
    }

    return prisma.$transaction(async (tx) => {
      if (input.mealCodes) {
        const targetMealTypes = await tx.mealType.findMany({
          where: { code: { in: input.mealCodes } },
        });
        const targetIds = new Set(targetMealTypes.map((m) => m.id));

        for (const assignment of existing.mealAssignments) {
          const shouldBeActive = targetIds.has(assignment.mealTypeId);
          if (assignment.isActive !== shouldBeActive) {
            await tx.mealFoodAssignment.update({
              where: { id: assignment.id },
              data: { isActive: shouldBeActive },
            });
          }
          targetIds.delete(assignment.mealTypeId);
        }

        for (const newMealTypeId of targetIds) {
          await tx.mealFoodAssignment.create({
            data: {
              mealTypeId: newMealTypeId,
              foodItemId: existing.id,
              sortOrder: 99,
            },
          });
        }
      }

      const updated = await tx.foodItem.update({
        where: { id: existing.id },
        data: {
          ...(input.tamilName !== undefined ? { tamilName: input.tamilName } : {}),
          ...(input.englishName !== undefined ? { englishName: input.englishName } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: {
          mealAssignments: {
            where: { isActive: true },
            include: { mealType: true },
          },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FOOD_ITEM_UPDATE',
          entityType: 'FoodItem',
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

  async updateFoodItemUnit(actor: ActorContext, id: string, input: UpdateFoodItemUnitInput) {
    const existing = await prisma.foodItem.findFirst({
      where: { id, restaurantId: actor.restaurantId },
    });

    if (!existing) {
      throw new NotFoundError('Food item not found', 'FOOD_ITEM_NOT_FOUND');
    }

    const customUnitName =
      input.unitType === UnitType.CUSTOM ? (input.customUnitName?.trim() ?? null) : null;

    return prisma.$transaction(async (tx) => {
      const updated = await tx.foodItem.update({
        where: { id: existing.id },
        data: {
          unitType: input.unitType,
          customUnitName,
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FOOD_ITEM_UNIT_UPDATE',
          entityType: 'FoodItem',
          entityId: updated.id,
          requestId: actor.requestId,
          beforeData: {
            unitType: existing.unitType,
            customUnitName: existing.customUnitName,
          },
          afterData: {
            unitType: updated.unitType,
            customUnitName: updated.customUnitName,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updated;
    });
  }

  async createMealSession(actor: ActorContext, input: CreateMealSessionInput) {
    const businessDate = parseBusinessDate(input.businessDate);

    const mealType = await prisma.mealType.findUnique({
      where: { code: input.mealCode },
    });

    if (!mealType) {
      throw new NotFoundError(`Meal type ${input.mealCode} not found`, 'MEAL_TYPE_NOT_FOUND');
    }

    const existing = await prisma.mealSession.findUnique({
      where: {
        restaurantId_mealTypeId_businessDate: {
          restaurantId: actor.restaurantId,
          mealTypeId: mealType.id,
          businessDate,
        },
      },
    });

    if (existing) {
      throw new ConflictError(
        `A meal session already exists for ${input.businessDate} (${input.mealCode})`,
        'DUPLICATE_MEAL_SESSION',
      );
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.mealSession.create({
        data: {
          restaurantId: actor.restaurantId,
          mealTypeId: mealType.id,
          businessDate,
          status: MealSessionStatus.DRAFT,
          notes: input.notes ?? null,
        },
        include: {
          mealType: true,
          entries: {
            include: { foodItem: true },
          },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'MEAL_SESSION_CREATE',
          entityType: 'MealSession',
          entityId: created.id,
          requestId: actor.requestId,
          afterData: {
            businessDate: input.businessDate,
            mealCode: input.mealCode,
            status: created.status,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });
  }

  async listMealSessions(restaurantId: string, query: ListMealSessionsQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);

    const where: Prisma.MealSessionWhereInput = {
      restaurantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.mealCode ? { mealType: { code: query.mealCode } } : {}),
      ...(query.fromDate || query.toDate
        ? {
            businessDate: {
              ...(query.fromDate ? { gte: parseBusinessDate(query.fromDate) } : {}),
              ...(query.toDate ? { lte: parseBusinessDate(query.toDate) } : {}),
            },
          }
        : {}),
    };

    const [sessions, total] = await Promise.all([
      prisma.mealSession.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ businessDate: 'desc' }, { mealType: { sortOrder: 'asc' } }],
        include: {
          mealType: true,
          _count: { select: { entries: true } },
        },
      }),
      prisma.mealSession.count({ where }),
    ]);

    return {
      items: sessions,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getMealSessionById(restaurantId: string, id: string) {
    const session = await prisma.mealSession.findFirst({
      where: { id, restaurantId },
      include: {
        mealType: {
          include: {
            foodAssignments: {
              where: {
                isActive: true,
                foodItem: { restaurantId, isActive: true },
              },
              orderBy: { sortOrder: 'asc' },
              include: { foodItem: true },
            },
          },
        },
        entries: {
          include: { foodItem: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!session) {
      throw new NotFoundError('Meal session not found', 'MEAL_SESSION_NOT_FOUND');
    }

    return session;
  }

  async getMealSessionsByDate(restaurantId: string, dateStr: string) {
    const businessDate = parseBusinessDate(dateStr);

    return prisma.mealSession.findMany({
      where: { restaurantId, businessDate },
      orderBy: { mealType: { sortOrder: 'asc' } },
      include: {
        mealType: true,
        entries: {
          include: { foodItem: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async createFoodEntry(actor: ActorContext, sessionId: string, input: CreateFoodEntryInput) {
    const session = await prisma.mealSession.findFirst({
      where: { id: sessionId, restaurantId: actor.restaurantId },
      include: { mealType: true },
    });

    if (!session) {
      throw new NotFoundError('Meal session not found', 'MEAL_SESSION_NOT_FOUND');
    }

    if (session.status === MealSessionStatus.CLOSED) {
      throw new ConflictError(
        'Cannot add entries to a closed meal session. Reopen the session first.',
        'SESSION_CLOSED',
      );
    }

    const foodItem = await prisma.foodItem.findFirst({
      where: { id: input.foodItemId, restaurantId: actor.restaurantId },
    });

    if (!foodItem) {
      throw new NotFoundError('Food item not found', 'FOOD_ITEM_NOT_FOUND');
    }

    if (!foodItem.isActive) {
      throw new UnprocessableEntityError(
        `Food item "${foodItem.tamilName}" is inactive and cannot be recorded`,
        'FOOD_ITEM_INACTIVE',
      );
    }

    if (!foodItem.unitType) {
      throw new UnprocessableEntityError(
        `Measurement unit is not configured for "${foodItem.tamilName}". Configure the unit before entering quantities.`,
        'UNIT_NOT_CONFIGURED',
      );
    }

    const assignment = await prisma.mealFoodAssignment.findUnique({
      where: {
        mealTypeId_foodItemId: {
          mealTypeId: session.mealTypeId,
          foodItemId: foodItem.id,
        },
      },
    });

    if (!assignment || !assignment.isActive) {
      throw new UnprocessableEntityError(
        `Food item "${foodItem.tamilName}" is not assigned to ${session.mealType.name}`,
        'FOOD_ITEM_NOT_ASSIGNED_TO_MEAL',
      );
    }

    const duplicateEntry = await prisma.foodEntry.findUnique({
      where: {
        mealSessionId_foodItemId: {
          mealSessionId: session.id,
          foodItemId: foodItem.id,
        },
      },
    });

    if (duplicateEntry) {
      throw new ConflictError(
        `An entry for "${foodItem.tamilName}" already exists in this meal session`,
        'DUPLICATE_FOOD_ENTRY',
      );
    }

    const { cookedQty, remainingQty, wastageQty, soldQty } = validateAndComputeQuantities(
      input.cookedQty,
      input.remainingQty,
      input.wastageQty,
    );

    return prisma.$transaction(async (tx) => {
      const locked = await lockSessionStatus(tx, session.id);
      if (locked.status === MealSessionStatus.CLOSED) {
        throw new ConflictError(
          'Cannot add entries to a closed meal session. Reopen the session first.',
          'SESSION_CLOSED',
        );
      }

      const created = await tx.foodEntry.create({
        data: {
          mealSessionId: session.id,
          foodItemId: foodItem.id,
          unitType: foodItem.unitType!,
          customUnitName: foodItem.customUnitName,
          cookedQty,
          remainingQty,
          wastageQty,
          soldQty,
          notes: input.notes ?? null,
        },
        include: { foodItem: true },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FOOD_ENTRY_CREATE',
          entityType: 'FoodEntry',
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

  async updateFoodEntry(
    actor: ActorContext,
    sessionId: string,
    entryId: string,
    input: UpdateFoodEntryInput,
  ) {
    const session = await prisma.mealSession.findFirst({
      where: { id: sessionId, restaurantId: actor.restaurantId },
    });

    if (!session) {
      throw new NotFoundError('Meal session not found', 'MEAL_SESSION_NOT_FOUND');
    }

    if (session.status === MealSessionStatus.CLOSED) {
      throw new ConflictError(
        'Cannot update entries in a closed meal session. Reopen the session first.',
        'SESSION_CLOSED',
      );
    }

    const existing = await prisma.foodEntry.findFirst({
      where: { id: entryId, mealSessionId: session.id },
    });

    if (!existing) {
      throw new NotFoundError('Food entry not found in this session', 'FOOD_ENTRY_NOT_FOUND');
    }

    const { cookedQty, remainingQty, wastageQty, soldQty } = validateAndComputeQuantities(
      input.cookedQty ?? existing.cookedQty,
      input.remainingQty ?? existing.remainingQty,
      input.wastageQty ?? existing.wastageQty,
    );

    return prisma.$transaction(async (tx) => {
      const locked = await lockSessionStatus(tx, session.id);
      if (locked.status === MealSessionStatus.CLOSED) {
        throw new ConflictError(
          'Cannot update entries in a closed meal session. Reopen the session first.',
          'SESSION_CLOSED',
        );
      }

      const updated = await tx.foodEntry.update({
        where: { id: existing.id },
        data: {
          cookedQty,
          remainingQty,
          wastageQty,
          soldQty,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: { foodItem: true },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'FOOD_ENTRY_UPDATE',
          entityType: 'FoodEntry',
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

  async closeMealSession(actor: ActorContext, sessionId: string, input: CloseSessionInput) {
    const session = await prisma.mealSession.findFirst({
      where: { id: sessionId, restaurantId: actor.restaurantId },
    });

    if (!session) {
      throw new NotFoundError('Meal session not found', 'MEAL_SESSION_NOT_FOUND');
    }

    if (session.status === MealSessionStatus.CLOSED) {
      throw new ConflictError('Meal session is already closed', 'SESSION_ALREADY_CLOSED');
    }

    return prisma.$transaction(async (tx) => {
      // Two simultaneous closes would otherwise both deduct stock with the same sequence.
      const locked = await lockSessionStatus(tx, session.id);
      if (locked.status === MealSessionStatus.CLOSED) {
        throw new ConflictError('Meal session is already closed', 'SESSION_ALREADY_CLOSED');
      }
      const nextCloseSequence = (locked.closeSequence ?? 0) + 1;

      const updated = await tx.mealSession.update({
        where: { id: session.id },
        data: {
          status: MealSessionStatus.CLOSED,
          closedAt: new Date(),
          closedById: actor.ownerId,
          closeSequence: nextCloseSequence,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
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
      });

      // Lock every ingredient this close will deduct (sorted, to avoid deadlocks with
      // concurrent purchases) so the read-modify-write below cannot lose an update.
      await lockRows(
        tx,
        'ingredients',
        updated.entries.flatMap((entry) =>
          (entry.foodItem.recipeItems ?? []).map((recipe) => recipe.ingredientId),
        ),
      );

      // Deduct configured recipe ingredients for confirmed entries in this closed session
      for (const entry of updated.entries) {
        const recipeItems = entry.foodItem.recipeItems ?? [];
        for (const recipe of recipeItems) {
          const basisQty =
            recipe.consumptionBasis === RecipeConsumptionBasis.SOLD
              ? toDecimal(entry.soldQty)
              : toDecimal(entry.cookedQty);

          if (basisQty.lessThanOrEqualTo(0)) continue;

          const rawConsumption = basisQty.mul(recipe.quantityPerFoodUnit).toDecimalPlaces(3);
          const convertedQty = convertQuantityUnit(
            rawConsumption,
            recipe.unitType,
            recipe.ingredient.baseUnit,
          );

          const freshIng = await tx.ingredient.findUnique({
            where: { id: recipe.ingredientId },
          });
          if (!freshIng) continue;

          if (toDecimal(freshIng.currentStock).lessThan(convertedQty)) {
            throw new UnprocessableEntityError(
              `Insufficient stock for "${freshIng.name}" required by "${entry.foodItem.tamilName}". Available: ${freshIng.currentStock.toFixed(3)} ${freshIng.baseUnit}, required: ${convertedQty.toFixed(3)} ${freshIng.baseUnit}`,
              'INSUFFICIENT_STOCK',
            );
          }

          const nextBalance = subtractDecimal(freshIng.currentStock, convertedQty);
          await tx.ingredient.update({
            where: { id: freshIng.id },
            data: { currentStock: nextBalance },
          });

          await tx.stockTransaction.create({
            data: {
              restaurantId: actor.restaurantId,
              ingredientId: freshIng.id,
              transactionType: StockTransactionType.CONSUMPTION_OUT,
              quantityDelta: convertedQty.negated(),
              inputQuantity: rawConsumption,
              inputUnit: recipe.unitType,
              unitCost: freshIng.lastUnitCost,
              balanceAfter: nextBalance,
              transactionDate: updated.businessDate,
              referenceType: 'FoodEntry',
              referenceId: `${entry.id}:v${nextCloseSequence}`,
              reason: `Recipe consumption (${entry.foodItem.tamilName} - ${updated.mealType.name})`,
            },
          });
        }
      }

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'MEAL_SESSION_CLOSE',
          entityType: 'MealSession',
          entityId: updated.id,
          requestId: actor.requestId,
          beforeData: { status: session.status },
          afterData: { status: updated.status, closedAt: updated.closedAt },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updated;
    });
  }

  async reopenMealSession(actor: ActorContext, sessionId: string, input: ReopenSessionInput) {
    const session = await prisma.mealSession.findFirst({
      where: { id: sessionId, restaurantId: actor.restaurantId },
    });

    if (!session) {
      throw new NotFoundError('Meal session not found', 'MEAL_SESSION_NOT_FOUND');
    }

    if (session.status === MealSessionStatus.DRAFT) {
      throw new ConflictError('Meal session is already open (DRAFT)', 'SESSION_ALREADY_DRAFT');
    }

    return prisma.$transaction(async (tx) => {
      const locked = await lockSessionStatus(tx, session.id);
      if (locked.status === MealSessionStatus.DRAFT) {
        throw new ConflictError('Meal session is already open (DRAFT)', 'SESSION_ALREADY_DRAFT');
      }

      const updated = await tx.mealSession.update({
        where: { id: session.id },
        data: {
          status: MealSessionStatus.DRAFT,
          reopenedAt: new Date(),
          reopenedById: actor.ownerId,
          reopenReason: input.reason,
        },
        include: {
          mealType: true,
          entries: { include: { foodItem: true } },
        },
      });

      // Reverse any recipe consumption stock transactions from the latest close cycle
      const closeSeq = locked.closeSequence ?? 0;
      const entryIds = (updated.entries ?? []).map((e) => `${e.id}:v${closeSeq}`);
      if (closeSeq > 0 && entryIds.length > 0) {
        const consumedTxns = await tx.stockTransaction.findMany({
          where: {
            restaurantId: actor.restaurantId,
            referenceType: 'FoodEntry',
            referenceId: { in: entryIds },
            transactionType: StockTransactionType.CONSUMPTION_OUT,
          },
          include: { ingredient: true },
        });

        await lockRows(
          tx,
          'ingredients',
          consumedTxns.map((txn) => txn.ingredientId),
        );

        for (const txn of consumedTxns) {
          const restoreQty = toDecimal(txn.quantityDelta).abs();
          const freshIng = await tx.ingredient.findUnique({
            where: { id: txn.ingredientId },
          });
          if (!freshIng) continue;

          const nextBalance = addDecimal(freshIng.currentStock, restoreQty);
          await tx.ingredient.update({
            where: { id: freshIng.id },
            data: { currentStock: nextBalance },
          });

          await tx.stockTransaction.create({
            data: {
              restaurantId: actor.restaurantId,
              ingredientId: freshIng.id,
              transactionType: StockTransactionType.ADJUSTMENT,
              quantityDelta: restoreQty,
              inputQuantity: restoreQty,
              inputUnit: freshIng.baseUnit,
              unitCost: freshIng.lastUnitCost,
              balanceAfter: nextBalance,
              transactionDate: updated.businessDate,
              referenceType: 'FoodEntryReversal',
              referenceId: txn.referenceId,
              reason: `Reversal on session reopen: ${input.reason}`,
            },
          });
        }
      }

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'MEAL_SESSION_REOPEN',
          entityType: 'MealSession',
          entityId: updated.id,
          requestId: actor.requestId,
          beforeData: { status: session.status, closedAt: session.closedAt },
          afterData: {
            status: updated.status,
            reopenedAt: updated.reopenedAt,
            reopenReason: input.reason,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return updated;
    });
  }
}

export const foodService = new FoodService();

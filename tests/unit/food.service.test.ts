import { MealCode, MealSessionStatus, UnitType } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConflictError,
  UnprocessableEntityError,
} from '../../src/common/errors/app-error';
import { prisma } from '../../src/database/prisma';
import { foodService } from '../../src/modules/food/food.service';

vi.mock('../../src/database/prisma', () => {
  const mockTx = {
    mealSession: {
      create: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    foodEntry: {
      create: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
    // Row locks (SELECT ... FOR UPDATE) taken inside transactions.
    $queryRawUnsafe: vi.fn(),
  };

  return {
    prisma: {
      mealType: { findUnique: vi.fn() },
      mealSession: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      foodItem: { findFirst: vi.fn() },
      mealFoodAssignment: { findUnique: vi.fn() },
      foodEntry: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      auditLog: { create: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
      __mockTx: mockTx,
    },
  };
});

const actor = {
  ownerId: '11111111-1111-1111-1111-111111111111',
  email: 'owner@srimurugabhavan.local',
  restaurantId: '22222222-2222-2222-2222-222222222222',
  requestId: 'req-123',
};

describe('FoodService business rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects duplicate meal session for the same business date and meal', async () => {
    vi.mocked(prisma.mealType.findUnique).mockResolvedValue({
      id: 'mt-1',
      code: MealCode.BREAKFAST,
      name: 'Breakfast',
      tamilName: 'காலை உணவு',
      sortOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(prisma.mealSession.findUnique).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      mealTypeId: 'mt-1',
      businessDate: new Date('2026-11-29T00:00:00.000Z'),
      status: MealSessionStatus.DRAFT,
      notes: null,
      closedAt: null,
      closedById: null,
      reopenedAt: null,
      reopenedById: null,
      reopenReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      foodService.createMealSession(actor, {
        businessDate: '2026-11-29',
        mealCode: MealCode.BREAKFAST,
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('rejects food entry when measurement unit is not configured', async () => {
    vi.mocked(prisma.mealSession.findFirst).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      mealTypeId: 'mt-1',
      status: MealSessionStatus.DRAFT,
      mealType: { name: 'Breakfast' },
    } as never);

    vi.mocked(prisma.foodItem.findFirst).mockResolvedValue({
      id: 'item-1',
      restaurantId: actor.restaurantId,
      tamilName: 'இட்லி',
      unitType: null,
      isActive: true,
    } as never);

    await expect(
      foodService.createFoodEntry(actor, 'session-1', {
        foodItemId: 'item-1',
        cookedQty: '100',
        remainingQty: '10',
        wastageQty: '0',
      }),
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it('rejects food entry when item is not assigned to the session meal', async () => {
    vi.mocked(prisma.mealSession.findFirst).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      mealTypeId: 'mt-1',
      status: MealSessionStatus.DRAFT,
      mealType: { name: 'Breakfast' },
    } as never);

    vi.mocked(prisma.foodItem.findFirst).mockResolvedValue({
      id: 'item-1',
      restaurantId: actor.restaurantId,
      tamilName: 'ரசம்',
      unitType: UnitType.LITRES,
      isActive: true,
    } as never);

    vi.mocked(prisma.mealFoodAssignment.findUnique).mockResolvedValue(null);

    await expect(
      foodService.createFoodEntry(actor, 'session-1', {
        foodItemId: 'item-1',
        cookedQty: '20',
        remainingQty: '5',
        wastageQty: '0',
      }),
    ).rejects.toThrow('not assigned to Breakfast');
  });

  it('rejects duplicate food entry for the same item in the same session', async () => {
    vi.mocked(prisma.mealSession.findFirst).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      mealTypeId: 'mt-1',
      status: MealSessionStatus.DRAFT,
      mealType: { name: 'Breakfast' },
    } as never);

    vi.mocked(prisma.foodItem.findFirst).mockResolvedValue({
      id: 'item-1',
      restaurantId: actor.restaurantId,
      tamilName: 'இட்லி',
      unitType: UnitType.PIECES,
      isActive: true,
    } as never);

    vi.mocked(prisma.mealFoodAssignment.findUnique).mockResolvedValue({
      id: 'assign-1',
      isActive: true,
    } as never);

    vi.mocked(prisma.foodEntry.findUnique).mockResolvedValue({
      id: 'entry-existing',
    } as never);

    await expect(
      foodService.createFoodEntry(actor, 'session-1', {
        foodItemId: 'item-1',
        cookedQty: '100',
        remainingQty: '10',
        wastageQty: '0',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('rejects entry updates on a CLOSED meal session', async () => {
    vi.mocked(prisma.mealSession.findFirst).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      status: MealSessionStatus.CLOSED,
    } as never);

    await expect(
      foodService.updateFoodEntry(actor, 'session-1', 'entry-1', {
        remainingQty: '5',
      }),
    ).rejects.toThrow('Cannot update entries in a closed meal session');
  });

  it('allows authorized reopen of a CLOSED session and logs audit record', async () => {
    vi.mocked(prisma.mealSession.findFirst).mockResolvedValue({
      id: 'session-1',
      restaurantId: actor.restaurantId,
      status: MealSessionStatus.CLOSED,
      closedAt: new Date(),
    } as never);

    const mockTx = (prisma as unknown as { __mockTx: { mealSession: { update: ReturnType<typeof vi.fn>; findUniqueOrThrow: ReturnType<typeof vi.fn> }; auditLog: { create: ReturnType<typeof vi.fn> } } }).__mockTx;
    mockTx.mealSession.findUniqueOrThrow.mockResolvedValue({
      status: MealSessionStatus.CLOSED,
      closeSequence: 0,
    });
    mockTx.mealSession.update.mockResolvedValue({
      id: 'session-1',
      status: MealSessionStatus.DRAFT,
      reopenedAt: new Date(),
      reopenReason: 'Fix wastage typo',
    });

    const result = await foodService.reopenMealSession(actor, 'session-1', {
      reason: 'Fix wastage typo',
    });

    expect(result.status).toBe(MealSessionStatus.DRAFT);
    expect(mockTx.auditLog.create).toHaveBeenCalledTimes(1);
  });
});

import { type Prisma, UnitType } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { parseUtcDate, todayBusinessDate } from '../../common/utils/date';
import { addDecimal, toDecimal } from '../../common/utils/decimal';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import type {
  DailyReportQuery,
  HistoryReportQuery,
  MealSummaryQuery,
  WastageReportQuery,
} from './reports.schema';

function toUtcDate(dateStr: string): Date {
  return parseUtcDate(dateStr);
}

function todayDateString(): string {
  return todayBusinessDate();
}

function formatUnitLabel(unitType: UnitType, customUnitName: string | null): string {
  return unitType === UnitType.CUSTOM ? (customUnitName ?? 'CUSTOM') : unitType;
}

interface UnitBucket {
  unitType: UnitType;
  customUnitName: string | null;
  unitLabel: string;
  cookedQty: Prisma.Decimal;
  remainingQty: Prisma.Decimal;
  wastageQty: Prisma.Decimal;
  soldQty: Prisma.Decimal;
  entryCount: number;
}

function accumulateByUnit(
  entries: Array<{
    unitType: UnitType;
    customUnitName: string | null;
    cookedQty: Prisma.Decimal;
    remainingQty: Prisma.Decimal;
    wastageQty: Prisma.Decimal;
    soldQty: Prisma.Decimal;
  }>,
) {
  const buckets = new Map<string, UnitBucket>();

  for (const entry of entries) {
    const unitLabel = formatUnitLabel(entry.unitType, entry.customUnitName);
    const key = `${entry.unitType}:${unitLabel}`;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        unitType: entry.unitType,
        customUnitName: entry.customUnitName,
        unitLabel,
        cookedQty: toDecimal(entry.cookedQty),
        remainingQty: toDecimal(entry.remainingQty),
        wastageQty: toDecimal(entry.wastageQty),
        soldQty: toDecimal(entry.soldQty),
        entryCount: 1,
      });
    } else {
      existing.cookedQty = addDecimal(existing.cookedQty, entry.cookedQty);
      existing.remainingQty = addDecimal(existing.remainingQty, entry.remainingQty);
      existing.wastageQty = addDecimal(existing.wastageQty, entry.wastageQty);
      existing.soldQty = addDecimal(existing.soldQty, entry.soldQty);
      existing.entryCount += 1;
    }
  }

  return Array.from(buckets.values()).map((b) => ({
    unitType: b.unitType,
    customUnitName: b.customUnitName,
    unitLabel: b.unitLabel,
    cookedQty: b.cookedQty.toFixed(3),
    remainingQty: b.remainingQty.toFixed(3),
    wastageQty: b.wastageQty.toFixed(3),
    soldQty: b.soldQty.toFixed(3),
    entryCount: b.entryCount,
  }));
}

export class ReportsService {
  async getDailyFoodReport(restaurantId: string, query: DailyReportQuery) {
    const dateStr = query.date ?? todayDateString();
    const businessDate = toUtcDate(dateStr);

    const sessions = await prisma.mealSession.findMany({
      where: { restaurantId, businessDate },
      orderBy: { mealType: { sortOrder: 'asc' } },
      include: {
        mealType: true,
        entries: {
          include: { foodItem: true },
          orderBy: { foodItem: { tamilName: 'asc' } },
        },
      },
    });

    const allEntries = sessions.flatMap((s) => s.entries);

    return {
      businessDate: dateStr,
      sessions: sessions.map((s) => ({
        sessionId: s.id,
        mealCode: s.mealType.code,
        mealName: s.mealType.name,
        mealTamilName: s.mealType.tamilName,
        status: s.status,
        totalsByUnit: accumulateByUnit(s.entries),
        entries: s.entries.map((e) => ({
          entryId: e.id,
          foodItemId: e.foodItemId,
          tamilName: e.foodItem.tamilName,
          englishName: e.foodItem.englishName,
          unitType: e.unitType,
          customUnitName: e.customUnitName,
          cookedQty: e.cookedQty.toFixed(3),
          remainingQty: e.remainingQty.toFixed(3),
          wastageQty: e.wastageQty.toFixed(3),
          soldQty: e.soldQty.toFixed(3),
        })),
      })),
      dailyTotalsByUnit: accumulateByUnit(allEntries),
    };
  }

  async getFoodHistoryReport(restaurantId: string, query: HistoryReportQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);

    const where: Prisma.FoodEntryWhereInput = {
      mealSession: {
        restaurantId,
        ...(query.mealCode ? { mealType: { code: query.mealCode } } : {}),
        ...(query.fromDate || query.toDate
          ? {
              businessDate: {
                ...(query.fromDate ? { gte: toUtcDate(query.fromDate) } : {}),
                ...(query.toDate ? { lte: toUtcDate(query.toDate) } : {}),
              },
            }
          : {}),
      },
      ...(query.foodItemId ? { foodItemId: query.foodItemId } : {}),
    };

    const [entries, total] = await Promise.all([
      prisma.foodEntry.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { mealSession: { businessDate: 'desc' } },
          { mealSession: { mealType: { sortOrder: 'asc' } } },
          { foodItem: { tamilName: 'asc' } },
        ],
        include: {
          foodItem: true,
          mealSession: {
            include: { mealType: true },
          },
        },
      }),
      prisma.foodEntry.count({ where }),
    ]);

    return {
      items: entries.map((e) => ({
        entryId: e.id,
        businessDate: e.mealSession.businessDate.toISOString().slice(0, 10),
        sessionStatus: e.mealSession.status,
        mealCode: e.mealSession.mealType.code,
        mealName: e.mealSession.mealType.name,
        foodItemId: e.foodItemId,
        tamilName: e.foodItem.tamilName,
        englishName: e.foodItem.englishName,
        unitType: e.unitType,
        customUnitName: e.customUnitName,
        cookedQty: e.cookedQty.toFixed(3),
        remainingQty: e.remainingQty.toFixed(3),
        wastageQty: e.wastageQty.toFixed(3),
        soldQty: e.soldQty.toFixed(3),
      })),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getMealSummaryReport(restaurantId: string, query: MealSummaryQuery) {
    const sessions = await prisma.mealSession.findMany({
      where: {
        restaurantId,
        ...(query.fromDate || query.toDate
          ? {
              businessDate: {
                ...(query.fromDate ? { gte: toUtcDate(query.fromDate) } : {}),
                ...(query.toDate ? { lte: toUtcDate(query.toDate) } : {}),
              },
            }
          : {}),
      },
      include: {
        mealType: true,
        entries: true,
      },
      orderBy: { mealType: { sortOrder: 'asc' } },
    });

    const mealTypes = await prisma.mealType.findMany({
      orderBy: { sortOrder: 'asc' },
    });

    const summary = mealTypes.map((mt) => {
      const mealSessions = sessions.filter((s) => s.mealTypeId === mt.id);
      const entries = mealSessions.flatMap((s) => s.entries);
      return {
        mealCode: mt.code,
        mealName: mt.name,
        mealTamilName: mt.tamilName,
        sessionCount: mealSessions.length,
        closedSessionCount: mealSessions.filter((s) => s.status === 'CLOSED').length,
        totalsByUnit: accumulateByUnit(entries),
      };
    });

    return {
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      meals: summary,
    };
  }

  async getWastageReport(restaurantId: string, query: WastageReportQuery) {
    const entries = await prisma.foodEntry.findMany({
      where: {
        wastageQty: { gt: 0 },
        mealSession: {
          restaurantId,
          ...(query.mealCode ? { mealType: { code: query.mealCode } } : {}),
          ...(query.fromDate || query.toDate
            ? {
                businessDate: {
                  ...(query.fromDate ? { gte: toUtcDate(query.fromDate) } : {}),
                  ...(query.toDate ? { lte: toUtcDate(query.toDate) } : {}),
                },
              }
            : {}),
        },
      },
      include: {
        foodItem: true,
        mealSession: { include: { mealType: true } },
      },
      orderBy: [{ mealSession: { businessDate: 'desc' } }],
    });

    const byItemMap = new Map<
      string,
      {
        foodItemId: string;
        tamilName: string;
        englishName: string | null;
        unitType: UnitType;
        customUnitName: string | null;
        totalWastageQty: Prisma.Decimal;
        totalCookedQty: Prisma.Decimal;
        occurrences: number;
      }
    >();

    for (const entry of entries) {
      const unitLabel = formatUnitLabel(entry.unitType, entry.customUnitName);
      const key = `${entry.foodItemId}:${entry.unitType}:${unitLabel}`;
      const existing = byItemMap.get(key);
      if (!existing) {
        byItemMap.set(key, {
          foodItemId: entry.foodItemId,
          tamilName: entry.foodItem.tamilName,
          englishName: entry.foodItem.englishName,
          unitType: entry.unitType,
          customUnitName: entry.customUnitName,
          totalWastageQty: toDecimal(entry.wastageQty),
          totalCookedQty: toDecimal(entry.cookedQty),
          occurrences: 1,
        });
      } else {
        existing.totalWastageQty = addDecimal(existing.totalWastageQty, entry.wastageQty);
        existing.totalCookedQty = addDecimal(existing.totalCookedQty, entry.cookedQty);
        existing.occurrences += 1;
      }
    }

    return {
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      totalsByUnit: accumulateByUnit(entries),
      items: Array.from(byItemMap.values()).map((item) => ({
        foodItemId: item.foodItemId,
        tamilName: item.tamilName,
        englishName: item.englishName,
        unitType: item.unitType,
        customUnitName: item.customUnitName,
        totalWastageQty: item.totalWastageQty.toFixed(3),
        totalCookedQty: item.totalCookedQty.toFixed(3),
        occurrences: item.occurrences,
      })),
    };
  }
}

export const reportsService = new ReportsService();

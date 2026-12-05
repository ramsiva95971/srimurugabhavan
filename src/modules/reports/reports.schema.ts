import { MealCode } from '@prisma/client';
import { z } from 'zod';

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const dailyReportQuerySchema = z.object({
  date: dateStringSchema.optional(),
});

export const historyReportQuerySchema = z.object({
  fromDate: dateStringSchema.optional(),
  toDate: dateStringSchema.optional(),
  foodItemId: z.string().uuid().optional(),
  mealCode: z.nativeEnum(MealCode).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const mealSummaryQuerySchema = z.object({
  fromDate: dateStringSchema.optional(),
  toDate: dateStringSchema.optional(),
});

export const wastageReportQuerySchema = z.object({
  fromDate: dateStringSchema.optional(),
  toDate: dateStringSchema.optional(),
  mealCode: z.nativeEnum(MealCode).optional(),
});

export type DailyReportQuery = z.infer<typeof dailyReportQuerySchema>;
export type HistoryReportQuery = z.infer<typeof historyReportQuerySchema>;
export type MealSummaryQuery = z.infer<typeof mealSummaryQuerySchema>;
export type WastageReportQuery = z.infer<typeof wastageReportQuerySchema>;

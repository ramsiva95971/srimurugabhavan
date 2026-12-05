import { MealCode, MealSessionStatus, UnitType } from '@prisma/client';
import { z } from 'zod';

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const decimalInputSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,9}(\.\d{1,3})?$/.test(val), {
    message: 'Quantity must be a non-negative number with up to 3 decimal places',
  });

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid UUID parameter'),
});

export const entryParamsSchema = z.object({
  id: z.string().uuid('Invalid meal session ID'),
  entryId: z.string().uuid('Invalid food entry ID'),
});

export const dateParamSchema = z.object({
  date: dateStringSchema,
});

export const listFoodItemsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  mealCode: z.nativeEnum(MealCode).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  unitConfigured: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(100).optional(),
});

export const createFoodItemSchema = z
  .object({
    tamilName: z.string().trim().min(1, 'Tamil name is required').max(150),
    englishName: z.string().trim().max(150).optional().nullable(),
    unitType: z.nativeEnum(UnitType).optional().nullable(),
    customUnitName: z.string().trim().max(60).optional().nullable(),
    mealCodes: z.array(z.nativeEnum(MealCode)).min(1, 'At least one meal assignment is required'),
  })
  .refine(
    (data) => {
      if (data.unitType === UnitType.CUSTOM) {
        return Boolean(data.customUnitName && data.customUnitName.trim().length > 0);
      }
      return true;
    },
    {
      message: 'customUnitName is required when unitType is CUSTOM',
      path: ['customUnitName'],
    },
  );

export const updateFoodItemSchema = z.object({
  tamilName: z.string().trim().min(1).max(150).optional(),
  englishName: z.string().trim().max(150).optional().nullable(),
  isActive: z.boolean().optional(),
  mealCodes: z.array(z.nativeEnum(MealCode)).min(1).optional(),
});

export const updateFoodItemUnitSchema = z
  .object({
    unitType: z.nativeEnum(UnitType),
    customUnitName: z.string().trim().max(60).optional().nullable(),
  })
  .refine(
    (data) => {
      if (data.unitType === UnitType.CUSTOM) {
        return Boolean(data.customUnitName && data.customUnitName.trim().length > 0);
      }
      return true;
    },
    {
      message: 'customUnitName is required when unitType is CUSTOM',
      path: ['customUnitName'],
    },
  );

export const createMealSessionSchema = z.object({
  businessDate: dateStringSchema,
  mealCode: z.nativeEnum(MealCode),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const listMealSessionsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  mealCode: z.nativeEnum(MealCode).optional(),
  status: z.nativeEnum(MealSessionStatus).optional(),
  fromDate: dateStringSchema.optional(),
  toDate: dateStringSchema.optional(),
});

export const createFoodEntrySchema = z.object({
  foodItemId: z.string().uuid('Valid foodItemId is required'),
  cookedQty: decimalInputSchema,
  remainingQty: decimalInputSchema,
  wastageQty: decimalInputSchema.optional().default('0'),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const updateFoodEntrySchema = z.object({
  cookedQty: decimalInputSchema.optional(),
  remainingQty: decimalInputSchema.optional(),
  wastageQty: decimalInputSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const closeSessionSchema = z.object({
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const reopenSessionSchema = z.object({
  reason: z.string().trim().min(3, 'Reopen reason is required (min 3 characters)').max(500),
});

export type ListFoodItemsQuery = z.infer<typeof listFoodItemsQuerySchema>;
export type CreateFoodItemInput = z.infer<typeof createFoodItemSchema>;
export type UpdateFoodItemInput = z.infer<typeof updateFoodItemSchema>;
export type UpdateFoodItemUnitInput = z.infer<typeof updateFoodItemUnitSchema>;
export type CreateMealSessionInput = z.infer<typeof createMealSessionSchema>;
export type ListMealSessionsQuery = z.infer<typeof listMealSessionsQuerySchema>;
export type CreateFoodEntryInput = z.infer<typeof createFoodEntrySchema>;
export type UpdateFoodEntryInput = z.infer<typeof updateFoodEntrySchema>;
export type CloseSessionInput = z.infer<typeof closeSessionSchema>;
export type ReopenSessionInput = z.infer<typeof reopenSessionSchema>;

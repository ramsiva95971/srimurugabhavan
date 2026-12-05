import { RecipeConsumptionBasis, StockTransactionType, UnitType } from '@prisma/client';
import { z } from 'zod';
import { isoDateRegex, isoDateSchemaMessage } from '../../common/utils/date';

const positiveQtySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,9}(\.\d{1,3})?$/.test(val) && Number(val) > 0, {
    message: 'Quantity must be a positive number with up to 3 decimal places',
  });

const nonNegativeQtySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,9}(\.\d{1,3})?$/.test(val), {
    message: 'Quantity must be a non-negative number with up to 3 decimal places',
  });

const signedQtySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^-?\d{1,9}(\.\d{1,3})?$/.test(val) && Number(val) !== 0, {
    message: 'Adjustment quantity must be a non-zero number with up to 3 decimal places',
  });

const nonNegativeMoneySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val), {
    message: 'Cost must be a non-negative number with up to 2 decimal places',
  });

export const inventoryUuidParamSchema = z.object({
  id: z.string().uuid('Invalid ID'),
});

export const createIngredientSchema = z
  .object({
    name: z.string().trim().min(1, 'Ingredient name is required').max(150),
    tamilName: z.string().trim().max(150).optional().nullable(),
    baseUnit: z.nativeEnum(UnitType),
    customUnitName: z.string().trim().max(60).optional().nullable(),
    reorderLevel: nonNegativeQtySchema.optional().default('0'),
    lastUnitCost: nonNegativeMoneySchema.optional().default('0'),
  })
  .refine(
    (data) =>
      data.baseUnit !== UnitType.CUSTOM ||
      Boolean(data.customUnitName && data.customUnitName.trim().length > 0),
    {
      message: 'customUnitName is required when baseUnit is CUSTOM',
      path: ['customUnitName'],
    },
  );

export const listIngredientsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  lowStockOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(100).optional(),
});

export const recordOpeningStockSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredientId is required'),
  quantity: positiveQtySchema,
  unit: z.nativeEnum(UnitType).optional(),
  unitCost: nonNegativeMoneySchema.optional(),
  transactionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const recordConsumptionSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredientId is required'),
  quantity: positiveQtySchema,
  unit: z.nativeEnum(UnitType).optional(),
  transactionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  reason: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const recordWastageSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredientId is required'),
  quantity: positiveQtySchema,
  unit: z.nativeEnum(UnitType).optional(),
  transactionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  reason: z.string().trim().min(2, 'Wastage reason is required').max(255),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const adjustStockSchema = z.object({
  ingredientId: z.string().uuid('Valid ingredientId is required'),
  quantityDelta: signedQtySchema,
  unit: z.nativeEnum(UnitType).optional(),
  transactionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  reason: z.string().trim().min(2, 'Adjustment reason is required').max(255),
  allowNegative: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const upsertRecipeItemSchema = z.object({
  foodItemId: z.string().uuid('Valid foodItemId is required'),
  ingredientId: z.string().uuid('Valid ingredientId is required'),
  quantityPerFoodUnit: positiveQtySchema,
  unitType: z.nativeEnum(UnitType),
  consumptionBasis: z
    .nativeEnum(RecipeConsumptionBasis)
    .optional()
    .default(RecipeConsumptionBasis.COOKED),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const consumptionReportQuerySchema = z.object({
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
});

export const listStockTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  ingredientId: z.string().uuid().optional(),
  transactionType: z.nativeEnum(StockTransactionType).optional(),
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
});

export type CreateIngredientInput = z.infer<typeof createIngredientSchema>;
export type ListIngredientsQuery = z.infer<typeof listIngredientsQuerySchema>;
export type RecordOpeningStockInput = z.infer<typeof recordOpeningStockSchema>;
export type RecordConsumptionInput = z.infer<typeof recordConsumptionSchema>;
export type RecordWastageInput = z.infer<typeof recordWastageSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type UpsertRecipeItemInput = z.infer<typeof upsertRecipeItemSchema>;
export type ListStockTransactionsQuery = z.infer<typeof listStockTransactionsQuerySchema>;
export type ConsumptionReportQuery = z.infer<typeof consumptionReportQuerySchema>;

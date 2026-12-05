import { PaymentMethod, PurchaseBillStatus, UnitType } from '@prisma/client';
import { z } from 'zod';
import { isoDateRegex, isoDateSchemaMessage } from '../../common/utils/date';

const positiveMoneySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
    message: 'Amount must be a positive number with up to 2 decimal places',
  });

const nonNegativeMoneySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val), {
    message: 'Amount must be a non-negative number with up to 2 decimal places',
  });

const positiveQtySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,9}(\.\d{1,3})?$/.test(val) && Number(val) > 0, {
    message: 'Quantity must be a positive number with up to 3 decimal places',
  });

export const purchaseUuidParamSchema = z.object({
  id: z.string().uuid('Invalid ID'),
});

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1, 'Supplier name is required').max(150),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  gstNumber: z.string().trim().max(30).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const updateSupplierSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  gstNumber: z.string().trim().max(30).optional().nullable(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const listSuppliersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  hasOutstanding: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(100).optional(),
});

export const createPurchaseBillSchema = z.object({
  supplierId: z.string().uuid('Valid supplierId is required'),
  billNumber: z.string().trim().min(1, 'Bill number is required').max(100),
  billDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  items: z
    .array(
      z.object({
        ingredientId: z.string().uuid().optional().nullable(),
        inputUnit: z.nativeEnum(UnitType).optional().nullable(),
        itemName: z.string().trim().min(1, 'Item name is required').max(150),
        quantity: positiveQtySchema,
        unitLabel: z.string().trim().min(1, 'Unit label is required').max(60),
        unitPrice: nonNegativeMoneySchema,
      }),
    )
    .min(1, 'At least one purchase item is required'),
  initialPayment: z
    .object({
      amount: positiveMoneySchema,
      paymentDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
      paymentMethod: z.nativeEnum(PaymentMethod),
      referenceNumber: z.string().trim().max(100).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const listPurchaseBillsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  supplierId: z.string().uuid().optional(),
  status: z.nativeEnum(PurchaseBillStatus).optional(),
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
});

export const recordPurchasePaymentSchema = z.object({
  amount: positiveMoneySchema,
  paymentDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const recordPurchaseReturnSchema = z.object({
  returnDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  returnAmount: positiveMoneySchema,
  ingredientId: z.string().uuid().optional().nullable(),
  returnQuantity: positiveQtySchema.optional().nullable(),
  inputUnit: z.nativeEnum(UnitType).optional().nullable(),
  reason: z.string().trim().min(1, 'Return reason is required').max(255),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type ListSuppliersQuery = z.infer<typeof listSuppliersQuerySchema>;
export type CreatePurchaseBillInput = z.infer<typeof createPurchaseBillSchema>;
export type ListPurchaseBillsQuery = z.infer<typeof listPurchaseBillsQuerySchema>;
export type RecordPurchasePaymentInput = z.infer<typeof recordPurchasePaymentSchema>;
export type RecordPurchaseReturnInput = z.infer<typeof recordPurchaseReturnSchema>;

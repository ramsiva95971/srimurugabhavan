import {
  FunctionEventType,
  FunctionOrderStatus,
  FunctionPaymentType,
  PaymentMethod,
} from '@prisma/client';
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

export const functionUuidParamSchema = z.object({
  id: z.string().uuid('Invalid function order ID'),
});

export const functionItemInputSchema = z.object({
  foodItemId: z.string().uuid().optional().nullable(),
  itemName: z.string().trim().min(1, 'Item name is required').max(150),
  quantity: positiveQtySchema,
  unitLabel: z.string().trim().min(1, 'Unit label is required').max(60),
  unitPrice: nonNegativeMoneySchema.optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createFunctionOrderSchema = z
  .object({
    customerName: z.string().trim().min(1, 'Customer name is required').max(150),
    customerPhone: z
      .string()
      .trim()
      .min(5, 'Enter a valid phone number (at least 5 characters)')
      .max(30, 'Phone number must be at most 30 characters')
      .regex(/^[0-9+\-\s()]+$/, 'Phone number can only contain digits, spaces, +, -, or ()'),
    eventType: z.nativeEnum(FunctionEventType),
    customEventType: z.string().trim().max(100).optional().nullable(),
    eventDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
    eventLocation: z.string().trim().min(1, 'Event location is required').max(500),
    guestCount: z.coerce.number().int().positive('Guest count must be positive'),
    agreedTotal: nonNegativeMoneySchema.optional(),
    advanceAmount: nonNegativeMoneySchema.optional(),
    advancePaymentMethod: z.nativeEnum(PaymentMethod).optional(),
    items: z.array(functionItemInputSchema).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine(
    (data) => {
      if (data.eventType === FunctionEventType.OTHER) {
        return Boolean(data.customEventType && data.customEventType.trim().length > 0);
      }
      return true;
    },
    {
      message: 'customEventType is required when eventType is OTHER',
      path: ['customEventType'],
    },
  );

export const updateFunctionOrderSchema = z.object({
  status: z.nativeEnum(FunctionOrderStatus).optional(),
  eventDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  eventLocation: z.string().trim().min(1).max(500).optional(),
  guestCount: z.coerce.number().int().positive().optional(),
  agreedTotal: nonNegativeMoneySchema.optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const listFunctionOrdersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.nativeEnum(FunctionOrderStatus).optional(),
  eventType: z.nativeEnum(FunctionEventType).optional(),
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  search: z.string().trim().max(100).optional(),
});

export const recordFunctionPaymentSchema = z.object({
  amount: positiveMoneySchema,
  paymentType: z.nativeEnum(FunctionPaymentType),
  paymentDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type FunctionItemInput = z.infer<typeof functionItemInputSchema>;
export type CreateFunctionOrderInput = z.infer<typeof createFunctionOrderSchema>;
export type UpdateFunctionOrderInput = z.infer<typeof updateFunctionOrderSchema>;
export type ListFunctionOrdersQuery = z.infer<typeof listFunctionOrdersQuerySchema>;
export type RecordFunctionPaymentInput = z.infer<typeof recordFunctionPaymentSchema>;

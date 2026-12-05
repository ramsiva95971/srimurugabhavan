import { AdvanceStatus, PaymentMethod, SalaryStatus } from '@prisma/client';
import { z } from 'zod';
import { isoDateRegex, isoDateSchemaMessage } from '../../common/utils/date';

const positiveMoneySchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => /^\d{1,10}(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
    message: 'Amount must be a positive number with up to 2 decimal places',
  });

export const payrollUuidParamSchema = z.object({
  id: z.string().uuid('Invalid record ID'),
});

export const createAdvanceSchema = z.object({
  staffId: z.string().uuid('Valid staffId is required'),
  amount: positiveMoneySchema,
  advanceDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const listAdvancesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  staffId: z.string().uuid().optional(),
  status: z.nativeEnum(AdvanceStatus).optional(),
});

export const generateSalarySchema = z.object({
  staffId: z.string().uuid('Valid staffId is required'),
  salaryYear: z.coerce.number().int().min(2020).max(2100),
  salaryMonth: z.coerce.number().int().min(1).max(12),
  baseSalary: positiveMoneySchema.optional(),
  deductions: z
    .array(
      z.object({
        amount: positiveMoneySchema,
        reason: z.string().trim().min(1).max(255),
        deductionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
      }),
    )
    .optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const listSalariesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  staffId: z.string().uuid().optional(),
  salaryYear: z.coerce.number().int().optional(),
  salaryMonth: z.coerce.number().int().min(1).max(12).optional(),
  status: z.nativeEnum(SalaryStatus).optional(),
});

export const addDeductionSchema = z.object({
  amount: positiveMoneySchema,
  reason: z.string().trim().min(1, 'Deduction reason is required').max(255),
  deductionDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
});

export const allocateAdvanceSchema = z.object({
  staffAdvanceId: z.string().uuid('Valid staffAdvanceId is required'),
  allocatedAmount: positiveMoneySchema,
});

export const recordSalaryPaymentSchema = z.object({
  amount: positiveMoneySchema,
  paymentDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const listSalaryPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  staffId: z.string().uuid().optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
});

export type CreateAdvanceInput = z.infer<typeof createAdvanceSchema>;
export type ListAdvancesQuery = z.infer<typeof listAdvancesQuerySchema>;
export type GenerateSalaryInput = z.infer<typeof generateSalarySchema>;
export type ListSalariesQuery = z.infer<typeof listSalariesQuerySchema>;
export type AddDeductionInput = z.infer<typeof addDeductionSchema>;
export type AllocateAdvanceInput = z.infer<typeof allocateAdvanceSchema>;
export type RecordSalaryPaymentInput = z.infer<typeof recordSalaryPaymentSchema>;
export type ListSalaryPaymentsQuery = z.infer<typeof listSalaryPaymentsQuerySchema>;

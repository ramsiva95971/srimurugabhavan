import { AttendanceStatus } from '@prisma/client';
import { z } from 'zod';
import { isoDateRegex, isoDateSchemaMessage } from '../../common/utils/date';

export const attendanceIdParamSchema = z.object({
  id: z.string().uuid('Invalid attendance ID'),
});

export const createAttendanceSchema = z.object({
  staffId: z.string().uuid('Valid staffId is required'),
  attendanceDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  status: z.nativeEnum(AttendanceStatus),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const updateAttendanceSchema = z.object({
  status: z.nativeEnum(AttendanceStatus).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const listAttendanceQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  staffId: z.string().uuid().optional(),
  status: z.nativeEnum(AttendanceStatus).optional(),
  date: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage).optional(),
});

export const attendanceReportQuerySchema = z.object({
  fromDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  toDate: z.string().regex(isoDateRegex, isoDateSchemaMessage),
  staffId: z.string().uuid().optional(),
});

export type CreateAttendanceInput = z.infer<typeof createAttendanceSchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;
export type AttendanceReportQuery = z.infer<typeof attendanceReportQuerySchema>;

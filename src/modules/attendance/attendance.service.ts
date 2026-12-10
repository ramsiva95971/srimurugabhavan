import { AttendanceStatus, type Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../common/errors/app-error';
import type { ActorContext } from '../../common/types/actor';
import { parseUtcDate } from '../../common/utils/date';
import { buildPaginationMeta, parsePagination } from '../../common/utils/pagination';
import { auditService } from '../audit/audit.service';
import type {
  AttendanceReportQuery,
  CreateAttendanceInput,
  ListAttendanceQuery,
  UpdateAttendanceInput,
} from './attendance.schema';

function getLocalTodayIso(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

export class AttendanceService {
  async recordAttendance(actor: ActorContext, input: CreateAttendanceInput) {
    const staff = await prisma.staff.findFirst({
      where: { id: input.staffId, restaurantId: actor.restaurantId },
    });

    if (!staff) {
      throw new NotFoundError('Staff member not found', 'STAFF_NOT_FOUND');
    }

    if (!staff.isActive) {
      throw new UnprocessableEntityError(
        `Staff member "${staff.fullName}" is inactive and cannot record attendance`,
        'STAFF_INACTIVE',
      );
    }

    const attendanceDate = parseUtcDate(input.attendanceDate, 'attendanceDate');

    if (input.attendanceDate < getLocalTodayIso()) {
      throw new UnprocessableEntityError(
        'Attendance for past dates is locked after 11:59 PM and cannot be modified',
        'ATTENDANCE_DATE_LOCKED',
      );
    }

    const duplicate = await prisma.attendance.findUnique({
      where: {
        staffId_attendanceDate: {
          staffId: staff.id,
          attendanceDate,
        },
      },
    });

    if (duplicate) {
      throw new ConflictError(
        `Attendance for "${staff.fullName}" on ${input.attendanceDate} already exists`,
        'DUPLICATE_ATTENDANCE',
      );
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.attendance.create({
        data: {
          staffId: staff.id,
          attendanceDate,
          status: input.status,
          notes: input.notes ?? null,
        },
        include: {
          staff: { select: { id: true, staffCode: true, fullName: true, designation: true } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'ATTENDANCE_CREATE',
          entityType: 'Attendance',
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

  async updateAttendance(actor: ActorContext, id: string, input: UpdateAttendanceInput) {
    const existing = await prisma.attendance.findFirst({
      where: { id, staff: { restaurantId: actor.restaurantId } },
    });

    if (!existing) {
      throw new NotFoundError('Attendance record not found', 'ATTENDANCE_NOT_FOUND');
    }

    const recordDateIso = existing.attendanceDate.toISOString().slice(0, 10);
    if (recordDateIso < getLocalTodayIso()) {
      throw new UnprocessableEntityError(
        'Attendance for past dates is locked after 11:59 PM and cannot be modified',
        'ATTENDANCE_DATE_LOCKED',
      );
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: {
          staff: { select: { id: true, staffCode: true, fullName: true, designation: true } },
        },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'ATTENDANCE_UPDATE',
          entityType: 'Attendance',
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

  async deleteAttendance(actor: ActorContext, id: string) {
    const existing = await prisma.attendance.findFirst({
      where: { id, staff: { restaurantId: actor.restaurantId } },
    });

    if (!existing) {
      throw new NotFoundError('Attendance record not found', 'ATTENDANCE_NOT_FOUND');
    }

    const recordDateIso = existing.attendanceDate.toISOString().slice(0, 10);
    if (recordDateIso < getLocalTodayIso()) {
      throw new UnprocessableEntityError(
        'Attendance for past dates is locked after 11:59 PM and cannot be modified',
        'ATTENDANCE_DATE_LOCKED',
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.attendance.delete({
        where: { id: existing.id },
      });

      await auditService.log(
        {
          actorId: actor.ownerId,
          actorEmail: actor.email,
          action: 'ATTENDANCE_DELETE',
          entityType: 'Attendance',
          entityId: existing.id,
          requestId: actor.requestId,
          beforeData: existing,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    return { id: existing.id, deleted: true };
  }

  async listAttendance(restaurantId: string, query: ListAttendanceQuery) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);

    const dateFilter: Prisma.DateTimeFilter | undefined = query.date
      ? { equals: parseUtcDate(query.date, 'date') }
      : query.fromDate || query.toDate
        ? {
            ...(query.fromDate ? { gte: parseUtcDate(query.fromDate, 'fromDate') } : {}),
            ...(query.toDate ? { lte: parseUtcDate(query.toDate, 'toDate') } : {}),
          }
        : undefined;

    const where: Prisma.AttendanceWhereInput = {
      staff: { restaurantId },
      ...(query.staffId ? { staffId: query.staffId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(dateFilter ? { attendanceDate: dateFilter } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.attendance.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ attendanceDate: 'desc' }, { staff: { fullName: 'asc' } }],
        include: {
          staff: { select: { id: true, staffCode: true, fullName: true, designation: true } },
        },
      }),
      prisma.attendance.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getAttendanceReport(restaurantId: string, query: AttendanceReportQuery) {
    const fromDate = parseUtcDate(query.fromDate, 'fromDate');
    const toDate = parseUtcDate(query.toDate, 'toDate');

    const records = await prisma.attendance.findMany({
      where: {
        staff: { restaurantId },
        ...(query.staffId ? { staffId: query.staffId } : {}),
        attendanceDate: { gte: fromDate, lte: toDate },
      },
      include: {
        staff: { select: { id: true, staffCode: true, fullName: true, designation: true } },
      },
      orderBy: { staff: { fullName: 'asc' } },
    });

    const summaryMap = new Map<
      string,
      {
        staffId: string;
        staffCode: string;
        fullName: string;
        designation: string;
        present: number;
        absent: number;
        halfDay: number;
        leave: number;
        totalMarkedDays: number;
      }
    >();

    for (const r of records) {
      let bucket = summaryMap.get(r.staffId);
      if (!bucket) {
        bucket = {
          staffId: r.staff.id,
          staffCode: r.staff.staffCode,
          fullName: r.staff.fullName,
          designation: r.staff.designation,
          present: 0,
          absent: 0,
          halfDay: 0,
          leave: 0,
          totalMarkedDays: 0,
        };
        summaryMap.set(r.staffId, bucket);
      }

      if (r.status === AttendanceStatus.PRESENT) bucket.present += 1;
      else if (r.status === AttendanceStatus.ABSENT) bucket.absent += 1;
      else if (r.status === AttendanceStatus.HALF_DAY) bucket.halfDay += 1;
      else if (r.status === AttendanceStatus.LEAVE) bucket.leave += 1;
      bucket.totalMarkedDays += 1;
    }

    return {
      fromDate: query.fromDate,
      toDate: query.toDate,
      staffSummary: Array.from(summaryMap.values()),
    };
  }
}

export const attendanceService = new AttendanceService();

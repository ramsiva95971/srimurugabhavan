import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { attendanceService } from './attendance.service';
import type {
  AttendanceReportQuery,
  CreateAttendanceInput,
  ListAttendanceQuery,
  UpdateAttendanceInput,
} from './attendance.schema';

export class AttendanceController {
  async recordAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await attendanceService.recordAttendance(
        extractActorContext(req),
        req.body as CreateAttendanceInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async updateAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await attendanceService.updateAttendance(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateAttendanceInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async deleteAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const deleted = await attendanceService.deleteAttendance(
        extractActorContext(req),
        req.params.id,
      );
      sendSuccess(req, res, deleted);
    } catch (error) {
      next(error);
    }
  }

  async listAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await attendanceService.listAttendance(
        req.auth!.restaurantId,
        req.query as unknown as ListAttendanceQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getAttendanceReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await attendanceService.getAttendanceReport(
        req.auth!.restaurantId,
        req.query as unknown as AttendanceReportQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }
}

export const attendanceController = new AttendanceController();

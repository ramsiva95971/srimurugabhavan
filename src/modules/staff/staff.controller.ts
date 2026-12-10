import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { staffService } from './staff.service';
import type {
  CreateStaffInput,
  ListStaffQuery,
  StaffHistoryQuery,
  UpdateStaffInput,
} from './staff.schema';

export class StaffController {
  async createStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await staffService.createStaff(
        extractActorContext(req),
        req.body as CreateStaffInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await staffService.listStaff(
        req.auth!.restaurantId,
        req.query as unknown as ListStaffQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getStaffById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const staff = await staffService.getStaffById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, staff);
    } catch (error) {
      next(error);
    }
  }

  async updateStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await staffService.updateStaff(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateStaffInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async deactivateStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await staffService.deactivateStaff(extractActorContext(req), req.params.id);
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async activateStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await staffService.activateStaff(extractActorContext(req), req.params.id);
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async deleteStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await staffService.deleteStaff(extractActorContext(req), req.params.id);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  }

  async getStaffHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as StaffHistoryQuery;
      const history = await staffService.getStaffHistory(
        req.auth!.restaurantId,
        req.params.id,
        query.year,
        query.month,
      );
      sendSuccess(req, res, history);
    } catch (error) {
      next(error);
    }
  }
}

export const staffController = new StaffController();

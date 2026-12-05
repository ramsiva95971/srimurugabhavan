import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/response';
import { reportsService } from './reports.service';
import type {
  DailyReportQuery,
  HistoryReportQuery,
  MealSummaryQuery,
  WastageReportQuery,
} from './reports.schema';

export class ReportsController {
  async getDailyFoodReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await reportsService.getDailyFoodReport(
        req.auth!.restaurantId,
        req.query as unknown as DailyReportQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }

  async getFoodHistoryReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await reportsService.getFoodHistoryReport(
        req.auth!.restaurantId,
        req.query as unknown as HistoryReportQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getMealSummaryReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await reportsService.getMealSummaryReport(
        req.auth!.restaurantId,
        req.query as unknown as MealSummaryQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }

  async getWastageReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await reportsService.getWastageReport(
        req.auth!.restaurantId,
        req.query as unknown as WastageReportQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }
}

export const reportsController = new ReportsController();

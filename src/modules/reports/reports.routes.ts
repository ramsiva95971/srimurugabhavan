import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { reportsController } from './reports.controller';
import {
  dailyReportQuerySchema,
  historyReportQuerySchema,
  mealSummaryQuerySchema,
  wastageReportQuerySchema,
} from './reports.schema';

const router = Router();
router.use(authMiddleware);

router.get(
  '/food/daily',
  validateRequest({ query: dailyReportQuerySchema }),
  reportsController.getDailyFoodReport.bind(reportsController),
);

router.get(
  '/food/history',
  validateRequest({ query: historyReportQuerySchema }),
  reportsController.getFoodHistoryReport.bind(reportsController),
);

router.get(
  '/food/meal-summary',
  validateRequest({ query: mealSummaryQuerySchema }),
  reportsController.getMealSummaryReport.bind(reportsController),
);

router.get(
  '/food/wastage',
  validateRequest({ query: wastageReportQuerySchema }),
  reportsController.getWastageReport.bind(reportsController),
);

export const reportsRoutes = router;

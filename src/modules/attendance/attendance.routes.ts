import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { attendanceController } from './attendance.controller';
import {
  attendanceIdParamSchema,
  attendanceReportQuerySchema,
  createAttendanceSchema,
  listAttendanceQuerySchema,
  updateAttendanceSchema,
} from './attendance.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createAttendanceSchema }),
  attendanceController.recordAttendance.bind(attendanceController),
);

router.get(
  '/',
  validateRequest({ query: listAttendanceQuerySchema }),
  attendanceController.listAttendance.bind(attendanceController),
);

router.get(
  '/report',
  validateRequest({ query: attendanceReportQuerySchema }),
  attendanceController.getAttendanceReport.bind(attendanceController),
);

router.patch(
  '/:id',
  validateRequest({ params: attendanceIdParamSchema, body: updateAttendanceSchema }),
  attendanceController.updateAttendance.bind(attendanceController),
);

router.delete(
  '/:id',
  validateRequest({ params: attendanceIdParamSchema }),
  attendanceController.deleteAttendance.bind(attendanceController),
);

export const attendanceRoutes = router;

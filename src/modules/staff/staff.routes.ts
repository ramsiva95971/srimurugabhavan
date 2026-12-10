import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { staffController } from './staff.controller';
import {
  createStaffSchema,
  listStaffQuerySchema,
  staffHistoryQuerySchema,
  staffUuidParamSchema,
  updateStaffSchema,
} from './staff.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createStaffSchema }),
  staffController.createStaff.bind(staffController),
);

router.get(
  '/',
  validateRequest({ query: listStaffQuerySchema }),
  staffController.listStaff.bind(staffController),
);

router.get(
  '/:id',
  validateRequest({ params: staffUuidParamSchema }),
  staffController.getStaffById.bind(staffController),
);

router.patch(
  '/:id',
  validateRequest({ params: staffUuidParamSchema, body: updateStaffSchema }),
  staffController.updateStaff.bind(staffController),
);

router.delete(
  '/:id',
  validateRequest({ params: staffUuidParamSchema }),
  staffController.deleteStaff.bind(staffController),
);

router.post(
  '/:id/deactivate',
  validateRequest({ params: staffUuidParamSchema }),
  staffController.deactivateStaff.bind(staffController),
);

router.post(
  '/:id/activate',
  validateRequest({ params: staffUuidParamSchema }),
  staffController.activateStaff.bind(staffController),
);

router.get(
  '/:id/history',
  validateRequest({ params: staffUuidParamSchema, query: staffHistoryQuerySchema }),
  staffController.getStaffHistory.bind(staffController),
);

export const staffRoutes = router;

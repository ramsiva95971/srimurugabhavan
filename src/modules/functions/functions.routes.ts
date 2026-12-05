import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { functionsController } from './functions.controller';
import {
  createFunctionOrderSchema,
  functionItemInputSchema,
  functionUuidParamSchema,
  listFunctionOrdersQuerySchema,
  recordFunctionPaymentSchema,
  updateFunctionOrderSchema,
} from './functions.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createFunctionOrderSchema }),
  functionsController.createOrder.bind(functionsController),
);

router.get(
  '/',
  validateRequest({ query: listFunctionOrdersQuerySchema }),
  functionsController.listOrders.bind(functionsController),
);

router.get(
  '/:id',
  validateRequest({ params: functionUuidParamSchema }),
  functionsController.getOrderById.bind(functionsController),
);

router.patch(
  '/:id',
  validateRequest({ params: functionUuidParamSchema, body: updateFunctionOrderSchema }),
  functionsController.updateOrder.bind(functionsController),
);

router.delete(
  '/:id',
  validateRequest({ params: functionUuidParamSchema }),
  functionsController.deleteOrder.bind(functionsController),
);

router.post(
  '/:id/items',
  idempotencyMiddleware,
  validateRequest({ params: functionUuidParamSchema, body: functionItemInputSchema }),
  functionsController.addOrderItem.bind(functionsController),
);

router.post(
  '/:id/payments',
  idempotencyMiddleware,
  validateRequest({ params: functionUuidParamSchema, body: recordFunctionPaymentSchema }),
  functionsController.recordPayment.bind(functionsController),
);

export const functionsRoutes = router;

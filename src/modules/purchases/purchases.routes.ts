import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { purchasesController } from './purchases.controller';
import {
  createPurchaseBillSchema,
  createSupplierSchema,
  listPurchaseBillsQuerySchema,
  listSuppliersQuerySchema,
  purchaseUuidParamSchema,
  recordPurchasePaymentSchema,
  recordPurchaseReturnSchema,
  updateSupplierSchema,
} from './purchases.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/suppliers',
  idempotencyMiddleware,
  validateRequest({ body: createSupplierSchema }),
  purchasesController.createSupplier.bind(purchasesController),
);

router.get(
  '/suppliers',
  validateRequest({ query: listSuppliersQuerySchema }),
  purchasesController.listSuppliers.bind(purchasesController),
);

router.get(
  '/suppliers/outstanding',
  purchasesController.getSupplierOutstandingReport.bind(purchasesController),
);

router.get(
  '/suppliers/:id',
  validateRequest({ params: purchaseUuidParamSchema }),
  purchasesController.getSupplierById.bind(purchasesController),
);

router.patch(
  '/suppliers/:id',
  validateRequest({ params: purchaseUuidParamSchema, body: updateSupplierSchema }),
  purchasesController.updateSupplier.bind(purchasesController),
);

router.post(
  '/bills',
  idempotencyMiddleware,
  validateRequest({ body: createPurchaseBillSchema }),
  purchasesController.createPurchaseBill.bind(purchasesController),
);

router.get(
  '/bills',
  validateRequest({ query: listPurchaseBillsQuerySchema }),
  purchasesController.listPurchaseBills.bind(purchasesController),
);

router.get(
  '/bills/:id',
  validateRequest({ params: purchaseUuidParamSchema }),
  purchasesController.getPurchaseBillById.bind(purchasesController),
);

router.post(
  '/bills/:id/payments',
  idempotencyMiddleware,
  validateRequest({ params: purchaseUuidParamSchema, body: recordPurchasePaymentSchema }),
  purchasesController.recordPurchasePayment.bind(purchasesController),
);

router.post(
  '/bills/:id/returns',
  idempotencyMiddleware,
  validateRequest({ params: purchaseUuidParamSchema, body: recordPurchaseReturnSchema }),
  purchasesController.recordPurchaseReturn.bind(purchasesController),
);

export const purchasesRoutes = router;

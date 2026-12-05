import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { payrollController } from './payroll.controller';
import {
  addDeductionSchema,
  allocateAdvanceSchema,
  createAdvanceSchema,
  generateSalarySchema,
  listAdvancesQuerySchema,
  listSalariesQuerySchema,
  listSalaryPaymentsQuerySchema,
  payrollUuidParamSchema,
  recordSalaryPaymentSchema,
} from './payroll.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/advances',
  idempotencyMiddleware,
  validateRequest({ body: createAdvanceSchema }),
  payrollController.createAdvance.bind(payrollController),
);

router.get(
  '/advances',
  validateRequest({ query: listAdvancesQuerySchema }),
  payrollController.listAdvances.bind(payrollController),
);

router.post(
  '/salaries',
  idempotencyMiddleware,
  validateRequest({ body: generateSalarySchema }),
  payrollController.generateSalaryRecord.bind(payrollController),
);

router.get(
  '/salaries',
  validateRequest({ query: listSalariesQuerySchema }),
  payrollController.listSalaryRecords.bind(payrollController),
);

router.get(
  '/salaries/:id',
  validateRequest({ params: payrollUuidParamSchema }),
  payrollController.getSalaryRecordById.bind(payrollController),
);

router.post(
  '/salaries/:id/deductions',
  idempotencyMiddleware,
  validateRequest({ params: payrollUuidParamSchema, body: addDeductionSchema }),
  payrollController.addDeduction.bind(payrollController),
);

router.post(
  '/salaries/:id/allocate-advance',
  idempotencyMiddleware,
  validateRequest({ params: payrollUuidParamSchema, body: allocateAdvanceSchema }),
  payrollController.allocateAdvance.bind(payrollController),
);

router.post(
  '/salaries/:id/payments',
  idempotencyMiddleware,
  validateRequest({ params: payrollUuidParamSchema, body: recordSalaryPaymentSchema }),
  payrollController.recordSalaryPayment.bind(payrollController),
);

router.get('/pending', payrollController.getPendingSalariesReport.bind(payrollController));

router.get(
  '/payments',
  validateRequest({ query: listSalaryPaymentsQuerySchema }),
  payrollController.listSalaryPayments.bind(payrollController),
);

export const payrollRoutes = router;

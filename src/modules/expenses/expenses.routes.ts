import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { expensesController } from './expenses.controller';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  expenseReportQuerySchema,
  expenseUuidParamSchema,
  listExpensesQuerySchema,
  updateExpenseCategorySchema,
  updateExpenseSchema,
} from './expenses.schema';

const router = Router();
router.use(authMiddleware);

router.post(
  '/categories',
  idempotencyMiddleware,
  validateRequest({ body: createExpenseCategorySchema }),
  expensesController.createCategory.bind(expensesController),
);

router.get('/categories', expensesController.listCategories.bind(expensesController));

router.patch(
  '/categories/:id',
  validateRequest({ params: expenseUuidParamSchema, body: updateExpenseCategorySchema }),
  expensesController.updateCategory.bind(expensesController),
);

router.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createExpenseSchema }),
  expensesController.createExpense.bind(expensesController),
);

router.get(
  '/',
  validateRequest({ query: listExpensesQuerySchema }),
  expensesController.listExpenses.bind(expensesController),
);

router.patch(
  '/:id',
  validateRequest({ params: expenseUuidParamSchema, body: updateExpenseSchema }),
  expensesController.updateExpense.bind(expensesController),
);

router.delete(
  '/:id',
  validateRequest({ params: expenseUuidParamSchema }),
  expensesController.deleteExpense.bind(expensesController),
);

router.get(
  '/report',
  validateRequest({ query: expenseReportQuerySchema }),
  expensesController.getExpenseReport.bind(expensesController),
);

export const expensesRoutes = router;

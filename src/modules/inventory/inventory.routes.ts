import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { inventoryController } from './inventory.controller';
import {
  adjustStockSchema,
  consumptionReportQuerySchema,
  createIngredientSchema,
  inventoryUuidParamSchema,
  listIngredientsQuerySchema,
  listStockTransactionsQuerySchema,
  recordConsumptionSchema,
  recordOpeningStockSchema,
  recordWastageSchema,
  upsertRecipeItemSchema,
} from './inventory.schema';

const router = Router();
router.use(authMiddleware);

router.get('/dashboard', inventoryController.getStockDashboard.bind(inventoryController));

router.post(
  '/ingredients',
  idempotencyMiddleware,
  validateRequest({ body: createIngredientSchema }),
  inventoryController.createIngredient.bind(inventoryController),
);

router.get(
  '/ingredients',
  validateRequest({ query: listIngredientsQuerySchema }),
  inventoryController.listIngredients.bind(inventoryController),
);

router.post(
  '/opening-stock',
  idempotencyMiddleware,
  validateRequest({ body: recordOpeningStockSchema }),
  inventoryController.recordOpeningStock.bind(inventoryController),
);

router.post(
  '/consumption',
  idempotencyMiddleware,
  validateRequest({ body: recordConsumptionSchema }),
  inventoryController.recordConsumption.bind(inventoryController),
);

router.post(
  '/wastage',
  idempotencyMiddleware,
  validateRequest({ body: recordWastageSchema }),
  inventoryController.recordWastage.bind(inventoryController),
);

router.post(
  '/adjustments',
  idempotencyMiddleware,
  validateRequest({ body: adjustStockSchema }),
  inventoryController.adjustStock.bind(inventoryController),
);

router.get(
  '/transactions',
  validateRequest({ query: listStockTransactionsQuerySchema }),
  inventoryController.listStockTransactions.bind(inventoryController),
);

router.get('/recipes', inventoryController.listRecipes.bind(inventoryController));

router.post(
  '/recipes',
  idempotencyMiddleware,
  validateRequest({ body: upsertRecipeItemSchema }),
  inventoryController.upsertRecipeItem.bind(inventoryController),
);

router.delete(
  '/recipes/:id',
  validateRequest({ params: inventoryUuidParamSchema }),
  inventoryController.deleteRecipeItem.bind(inventoryController),
);

router.get(
  '/reports/consumption',
  validateRequest({ query: consumptionReportQuerySchema }),
  inventoryController.getConsumptionReport.bind(inventoryController),
);

export const inventoryRoutes = router;

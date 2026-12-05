import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { idempotencyMiddleware } from '../../common/middleware/idempotency.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { foodController } from './food.controller';
import {
  closeSessionSchema,
  createFoodEntrySchema,
  createFoodItemSchema,
  createMealSessionSchema,
  dateParamSchema,
  entryParamsSchema,
  listFoodItemsQuerySchema,
  listMealSessionsQuerySchema,
  reopenSessionSchema,
  updateFoodEntrySchema,
  updateFoodItemSchema,
  updateFoodItemUnitSchema,
  uuidParamSchema,
} from './food.schema';

const mealTypesRouter = Router();
mealTypesRouter.use(authMiddleware);
mealTypesRouter.get('/', foodController.listMealTypes.bind(foodController));

const foodItemsRouter = Router();
foodItemsRouter.use(authMiddleware);
foodItemsRouter.get(
  '/',
  validateRequest({ query: listFoodItemsQuerySchema }),
  foodController.listFoodItems.bind(foodController),
);
foodItemsRouter.get(
  '/:id',
  validateRequest({ params: uuidParamSchema }),
  foodController.getFoodItemById.bind(foodController),
);
foodItemsRouter.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createFoodItemSchema }),
  foodController.createFoodItem.bind(foodController),
);
foodItemsRouter.patch(
  '/:id',
  validateRequest({ params: uuidParamSchema, body: updateFoodItemSchema }),
  foodController.updateFoodItem.bind(foodController),
);
foodItemsRouter.patch(
  '/:id/unit',
  validateRequest({ params: uuidParamSchema, body: updateFoodItemUnitSchema }),
  foodController.updateFoodItemUnit.bind(foodController),
);

const mealSessionsRouter = Router();
mealSessionsRouter.use(authMiddleware);
mealSessionsRouter.post(
  '/',
  idempotencyMiddleware,
  validateRequest({ body: createMealSessionSchema }),
  foodController.createMealSession.bind(foodController),
);
mealSessionsRouter.get(
  '/',
  validateRequest({ query: listMealSessionsQuerySchema }),
  foodController.listMealSessions.bind(foodController),
);
mealSessionsRouter.get(
  '/by-date/:date',
  validateRequest({ params: dateParamSchema }),
  foodController.getMealSessionsByDate.bind(foodController),
);
mealSessionsRouter.get(
  '/:id',
  validateRequest({ params: uuidParamSchema }),
  foodController.getMealSessionById.bind(foodController),
);
mealSessionsRouter.post(
  '/:id/entries',
  idempotencyMiddleware,
  validateRequest({ params: uuidParamSchema, body: createFoodEntrySchema }),
  foodController.createFoodEntry.bind(foodController),
);
mealSessionsRouter.patch(
  '/:id/entries/:entryId',
  validateRequest({ params: entryParamsSchema, body: updateFoodEntrySchema }),
  foodController.updateFoodEntry.bind(foodController),
);
mealSessionsRouter.post(
  '/:id/close',
  validateRequest({ params: uuidParamSchema, body: closeSessionSchema }),
  foodController.closeMealSession.bind(foodController),
);
mealSessionsRouter.post(
  '/:id/reopen',
  validateRequest({ params: uuidParamSchema, body: reopenSessionSchema }),
  foodController.reopenMealSession.bind(foodController),
);

export { mealTypesRouter, foodItemsRouter, mealSessionsRouter };

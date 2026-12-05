import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/response';
import { foodService, type ActorContext } from './food.service';
import type {
  CloseSessionInput,
  CreateFoodEntryInput,
  CreateFoodItemInput,
  CreateMealSessionInput,
  ListFoodItemsQuery,
  ListMealSessionsQuery,
  ReopenSessionInput,
  UpdateFoodEntryInput,
  UpdateFoodItemInput,
  UpdateFoodItemUnitInput,
} from './food.schema';

function getActor(req: Request): ActorContext {
  return {
    ownerId: req.auth!.ownerId,
    email: req.auth!.email,
    restaurantId: req.auth!.restaurantId,
    requestId: req.requestId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

export class FoodController {
  async listMealTypes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const mealTypes = await foodService.listMealTypes(req.auth!.restaurantId);
      sendSuccess(req, res, mealTypes);
    } catch (error) {
      next(error);
    }
  }

  async listFoodItems(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await foodService.listFoodItems(
        req.auth!.restaurantId,
        req.query as unknown as ListFoodItemsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getFoodItemById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await foodService.getFoodItemById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, item);
    } catch (error) {
      next(error);
    }
  }

  async createFoodItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await foodService.createFoodItem(
        getActor(req),
        req.body as CreateFoodItemInput,
      );
      sendSuccess(req, res, item, 201);
    } catch (error) {
      next(error);
    }
  }

  async updateFoodItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await foodService.updateFoodItem(
        getActor(req),
        req.params.id,
        req.body as UpdateFoodItemInput,
      );
      sendSuccess(req, res, item);
    } catch (error) {
      next(error);
    }
  }

  async updateFoodItemUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await foodService.updateFoodItemUnit(
        getActor(req),
        req.params.id,
        req.body as UpdateFoodItemUnitInput,
      );
      sendSuccess(req, res, item);
    } catch (error) {
      next(error);
    }
  }

  async createMealSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const session = await foodService.createMealSession(
        getActor(req),
        req.body as CreateMealSessionInput,
      );
      sendSuccess(req, res, session, 201);
    } catch (error) {
      next(error);
    }
  }

  async listMealSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await foodService.listMealSessions(
        req.auth!.restaurantId,
        req.query as unknown as ListMealSessionsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getMealSessionById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const session = await foodService.getMealSessionById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, session);
    } catch (error) {
      next(error);
    }
  }

  async getMealSessionsByDate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessions = await foodService.getMealSessionsByDate(
        req.auth!.restaurantId,
        req.params.date,
      );
      sendSuccess(req, res, sessions);
    } catch (error) {
      next(error);
    }
  }

  async createFoodEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const entry = await foodService.createFoodEntry(
        getActor(req),
        req.params.id,
        req.body as CreateFoodEntryInput,
      );
      sendSuccess(req, res, entry, 201);
    } catch (error) {
      next(error);
    }
  }

  async updateFoodEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const entry = await foodService.updateFoodEntry(
        getActor(req),
        req.params.id,
        req.params.entryId,
        req.body as UpdateFoodEntryInput,
      );
      sendSuccess(req, res, entry);
    } catch (error) {
      next(error);
    }
  }

  async closeMealSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const session = await foodService.closeMealSession(
        getActor(req),
        req.params.id,
        (req.body ?? {}) as CloseSessionInput,
      );
      sendSuccess(req, res, session);
    } catch (error) {
      next(error);
    }
  }

  async reopenMealSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const session = await foodService.reopenMealSession(
        getActor(req),
        req.params.id,
        req.body as ReopenSessionInput,
      );
      sendSuccess(req, res, session);
    } catch (error) {
      next(error);
    }
  }
}

export const foodController = new FoodController();

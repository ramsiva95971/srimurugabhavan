import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { inventoryService } from './inventory.service';
import type {
  AdjustStockInput,
  ConsumptionReportQuery,
  CreateIngredientInput,
  ListIngredientsQuery,
  ListStockTransactionsQuery,
  RecordConsumptionInput,
  RecordOpeningStockInput,
  RecordWastageInput,
  UpsertRecipeItemInput,
} from './inventory.schema';

export class InventoryController {
  async createIngredient(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await inventoryService.createIngredient(
        extractActorContext(req),
        req.body as CreateIngredientInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listIngredients(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.listIngredients(
        req.auth!.restaurantId,
        req.query as unknown as ListIngredientsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async recordOpeningStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.recordOpeningStock(
        extractActorContext(req),
        req.body as RecordOpeningStockInput,
      );
      sendSuccess(req, res, result, 201);
    } catch (error) {
      next(error);
    }
  }

  async recordConsumption(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.recordConsumption(
        extractActorContext(req),
        req.body as RecordConsumptionInput,
      );
      sendSuccess(req, res, result, 201);
    } catch (error) {
      next(error);
    }
  }

  async recordWastage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.recordWastage(
        extractActorContext(req),
        req.body as RecordWastageInput,
      );
      sendSuccess(req, res, result, 201);
    } catch (error) {
      next(error);
    }
  }

  async adjustStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.adjustStock(
        extractActorContext(req),
        req.body as AdjustStockInput,
      );
      sendSuccess(req, res, result, 201);
    } catch (error) {
      next(error);
    }
  }

  async upsertRecipeItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.upsertRecipeItem(
        extractActorContext(req),
        req.body as UpsertRecipeItemInput,
      );
      sendSuccess(req, res, result, 201);
    } catch (error) {
      next(error);
    }
  }

  async listRecipes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const recipes = await inventoryService.listRecipes(req.auth!.restaurantId);
      sendSuccess(req, res, recipes);
    } catch (error) {
      next(error);
    }
  }

  async deleteRecipeItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.deleteRecipeItem(
        extractActorContext(req),
        req.params.id,
      );
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  }

  async listStockTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await inventoryService.listStockTransactions(
        req.auth!.restaurantId,
        req.query as unknown as ListStockTransactionsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getStockDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dashboard = await inventoryService.getStockDashboard(req.auth!.restaurantId);
      sendSuccess(req, res, dashboard);
    } catch (error) {
      next(error);
    }
  }

  async getConsumptionReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await inventoryService.getConsumptionReport(
        req.auth!.restaurantId,
        req.query as unknown as ConsumptionReportQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }
}

export const inventoryController = new InventoryController();

import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { functionsService } from './functions.service';
import type {
  CreateFunctionOrderInput,
  FunctionItemInput,
  ListFunctionOrdersQuery,
  RecordFunctionPaymentInput,
  UpdateFunctionOrderInput,
} from './functions.schema';

export class FunctionsController {
  async createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await functionsService.createOrder(
        extractActorContext(req),
        req.body as CreateFunctionOrderInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await functionsService.listOrders(
        req.auth!.restaurantId,
        req.query as unknown as ListFunctionOrdersQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const order = await functionsService.getOrderById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, order);
    } catch (error) {
      next(error);
    }
  }

  async updateOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await functionsService.updateOrder(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateFunctionOrderInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async addOrderItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await functionsService.addOrderItem(
        extractActorContext(req),
        req.params.id,
        req.body as FunctionItemInput,
      );
      sendSuccess(req, res, item, 201);
    } catch (error) {
      next(error);
    }
  }

  async recordPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await functionsService.recordPayment(
        extractActorContext(req),
        req.params.id,
        req.body as RecordFunctionPaymentInput,
      );
      sendSuccess(req, res, updated, 201);
    } catch (error) {
      next(error);
    }
  }

  async deleteOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await functionsService.deleteOrder(extractActorContext(req), req.params.id);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  }
}

export const functionsController = new FunctionsController();

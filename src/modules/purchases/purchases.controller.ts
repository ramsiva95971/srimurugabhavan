import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { purchasesService } from './purchases.service';
import type {
  CreatePurchaseBillInput,
  CreateSupplierInput,
  ListPurchaseBillsQuery,
  ListSuppliersQuery,
  RecordPurchasePaymentInput,
  RecordPurchaseReturnInput,
  UpdateSupplierInput,
} from './purchases.schema';

export class PurchasesController {
  async createSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await purchasesService.createSupplier(
        extractActorContext(req),
        req.body as CreateSupplierInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listSuppliers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await purchasesService.listSuppliers(
        req.auth!.restaurantId,
        req.query as unknown as ListSuppliersQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getSupplierById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const supplier = await purchasesService.getSupplierById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, supplier);
    } catch (error) {
      next(error);
    }
  }

  async updateSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await purchasesService.updateSupplier(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateSupplierInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async getSupplierOutstandingReport(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const report = await purchasesService.getSupplierOutstandingReport(req.auth!.restaurantId);
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }

  async createPurchaseBill(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await purchasesService.createPurchaseBill(
        extractActorContext(req),
        req.body as CreatePurchaseBillInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listPurchaseBills(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await purchasesService.listPurchaseBills(
        req.auth!.restaurantId,
        req.query as unknown as ListPurchaseBillsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getPurchaseBillById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const bill = await purchasesService.getPurchaseBillById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, bill);
    } catch (error) {
      next(error);
    }
  }

  async recordPurchasePayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await purchasesService.recordPurchasePayment(
        extractActorContext(req),
        req.params.id,
        req.body as RecordPurchasePaymentInput,
      );
      sendSuccess(req, res, updated, 201);
    } catch (error) {
      next(error);
    }
  }

  async recordPurchaseReturn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await purchasesService.recordPurchaseReturn(
        extractActorContext(req),
        req.params.id,
        req.body as RecordPurchaseReturnInput,
      );
      sendSuccess(req, res, updated, 201);
    } catch (error) {
      next(error);
    }
  }
}

export const purchasesController = new PurchasesController();

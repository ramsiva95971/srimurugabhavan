import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { payrollService } from './payroll.service';
import type {
  AddDeductionInput,
  AllocateAdvanceInput,
  CreateAdvanceInput,
  GenerateSalaryInput,
  ListAdvancesQuery,
  ListSalariesQuery,
  ListSalaryPaymentsQuery,
  RecordSalaryPaymentInput,
} from './payroll.schema';

export class PayrollController {
  async createAdvance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await payrollService.createAdvance(
        extractActorContext(req),
        req.body as CreateAdvanceInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listAdvances(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await payrollService.listAdvances(
        req.auth!.restaurantId,
        req.query as unknown as ListAdvancesQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async generateSalaryRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await payrollService.generateSalaryRecord(
        extractActorContext(req),
        req.body as GenerateSalaryInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listSalaryRecords(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await payrollService.listSalaryRecords(
        req.auth!.restaurantId,
        req.query as unknown as ListSalariesQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getSalaryRecordById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const record = await payrollService.getSalaryRecordById(req.auth!.restaurantId, req.params.id);
      sendSuccess(req, res, record);
    } catch (error) {
      next(error);
    }
  }

  async addDeduction(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await payrollService.addDeduction(
        extractActorContext(req),
        req.params.id,
        req.body as AddDeductionInput,
      );
      sendSuccess(req, res, updated, 201);
    } catch (error) {
      next(error);
    }
  }

  async allocateAdvance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await payrollService.allocateAdvance(
        extractActorContext(req),
        req.params.id,
        req.body as AllocateAdvanceInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async recordSalaryPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await payrollService.recordSalaryPayment(
        extractActorContext(req),
        req.params.id,
        req.body as RecordSalaryPaymentInput,
      );
      sendSuccess(req, res, updated, 201);
    } catch (error) {
      next(error);
    }
  }

  async getPendingSalariesReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await payrollService.getPendingSalariesReport(req.auth!.restaurantId);
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }

  async listSalaryPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await payrollService.listSalaryPayments(
        req.auth!.restaurantId,
        req.query as unknown as ListSalaryPaymentsQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }
}

export const payrollController = new PayrollController();

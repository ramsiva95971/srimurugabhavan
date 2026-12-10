import type { NextFunction, Request, Response } from 'express';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { expensesService } from './expenses.service';
import type {
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  ExpenseReportQuery,
  ListExpensesQuery,
  UpdateExpenseCategoryInput,
  UpdateExpenseInput,
} from './expenses.schema';

export class ExpensesController {
  async createCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await expensesService.createCategory(
        extractActorContext(req),
        req.body as CreateExpenseCategoryInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async listCategories(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const categories = await expensesService.listCategories(req.auth!.restaurantId);
      sendSuccess(req, res, categories);
    } catch (error) {
      next(error);
    }
  }

  async updateCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await expensesService.updateCategory(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateExpenseCategoryInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async createExpense(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await expensesService.createExpense(
        extractActorContext(req),
        req.body as CreateExpenseInput,
      );
      sendSuccess(req, res, created, 201);
    } catch (error) {
      next(error);
    }
  }

  async updateExpense(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await expensesService.updateExpense(
        extractActorContext(req),
        req.params.id,
        req.body as UpdateExpenseInput,
      );
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  }

  async deleteExpense(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const deleted = await expensesService.deleteExpense(
        extractActorContext(req),
        req.params.id,
      );
      sendSuccess(req, res, deleted);
    } catch (error) {
      next(error);
    }
  }

  async listExpenses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await expensesService.listExpenses(
        req.auth!.restaurantId,
        req.query as unknown as ListExpensesQuery,
      );
      sendSuccess(req, res, result.items, 200, result.meta);
    } catch (error) {
      next(error);
    }
  }

  async getExpenseReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await expensesService.getExpenseReport(
        req.auth!.restaurantId,
        req.query as unknown as ExpenseReportQuery,
      );
      sendSuccess(req, res, report);
    } catch (error) {
      next(error);
    }
  }
}

export const expensesController = new ExpensesController();

import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/response';
import { authService } from './auth.service';
import type {
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  UpdateCredentialsInput,
} from './auth.schema';

function extractMeta(req: Request) {
  return {
    requestId: req.requestId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

export class AuthController {
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.login(req.body as LoginInput, extractMeta(req));
      sendSuccess(req, res, result, 200);
    } catch (error) {
      next(error);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.refresh(req.body as RefreshTokenInput, extractMeta(req));
      sendSuccess(req, res, result, 200);
    } catch (error) {
      next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.logout(req.body as LogoutInput, extractMeta(req));
      sendSuccess(req, res, { message: 'Logged out successfully' }, 200);
    } catch (error) {
      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const profile = await authService.getProfile(req.auth!.ownerId, req.auth!.restaurantId);
      sendSuccess(req, res, profile, 200);
    } catch (error) {
      next(error);
    }
  }

  async updateCredentials(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.updateCredentials(
        req.auth!.ownerId,
        req.body as UpdateCredentialsInput,
        extractMeta(req),
      );
      sendSuccess(req, res, result, 200);
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();

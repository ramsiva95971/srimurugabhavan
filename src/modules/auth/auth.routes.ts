import { Router } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { authRateLimiter } from '../../common/middleware/rate-limit.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { authController } from './auth.controller';
import {
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  updateCredentialsSchema,
} from './auth.schema';

const router = Router();

router.post(
  '/login',
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  authController.login.bind(authController),
);

router.post(
  '/refresh',
  authRateLimiter,
  validateRequest({ body: refreshTokenSchema }),
  authController.refresh.bind(authController),
);

router.post(
  '/logout',
  validateRequest({ body: logoutSchema }),
  authController.logout.bind(authController),
);

router.get('/me', authMiddleware, authController.me.bind(authController));

router.patch(
  '/credentials',
  authMiddleware,
  validateRequest({ body: updateCredentialsSchema }),
  authController.updateCredentials.bind(authController),
);

export const authRoutes = router;

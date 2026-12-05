import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import { UnauthorizedError } from '../errors/app-error';
import type { AccessTokenPayload } from '../../modules/auth/auth.service';

export async function authMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header', 'MISSING_TOKEN');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Missing access token', 'MISSING_TOKEN');
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired access token', 'INVALID_TOKEN');
    }

    if (decoded.type !== 'access' || !decoded.sub || !decoded.restaurantId) {
      throw new UnauthorizedError('Malformed access token payload', 'INVALID_TOKEN');
    }

    const owner = await prisma.owner.findUnique({
      where: { id: decoded.sub },
      select: { id: true, email: true, isActive: true },
    });

    if (!owner || !owner.isActive) {
      throw new UnauthorizedError('Owner account is inactive or does not exist', 'OWNER_INACTIVE');
    }

    req.auth = {
      ownerId: owner.id,
      email: owner.email,
      restaurantId: decoded.restaurantId,
    };

    next();
  } catch (error) {
    next(error);
  }
}

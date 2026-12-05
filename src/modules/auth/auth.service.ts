import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import { UnauthorizedError } from '../../common/errors/app-error';
import { auditService } from '../audit/audit.service';
import type { LoginInput, LogoutInput, RefreshTokenInput } from './auth.schema';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  restaurantId: string;
  type: 'access';
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  owner: {
    id: string;
    email: string;
    fullName: string;
  };
  restaurant: {
    id: string;
    name: string;
    tamilName: string | null;
  };
}

export interface RequestMetadata {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

function hashRefreshToken(rawToken: string): string {
  return crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(rawToken).digest('hex');
}

function generateRawRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export class AuthService {
  async login(input: LoginInput, meta: RequestMetadata): Promise<AuthTokensResponse> {
    const email = input.email.toLowerCase();

    const owner = await prisma.owner.findUnique({
      where: { email },
      include: {
        restaurants: {
          where: { isActive: true },
          take: 1,
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!owner || !owner.isActive) {
      await auditService.log({
        actorEmail: email,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'Owner',
        entityId: owner?.id ?? 'unknown',
        requestId: meta.requestId,
        afterData: { reason: 'Invalid credentials or inactive owner' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(input.password, owner.passwordHash);
    if (!passwordMatches) {
      await auditService.log({
        actorId: owner.id,
        actorEmail: owner.email,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'Owner',
        entityId: owner.id,
        requestId: meta.requestId,
        afterData: { reason: 'Password mismatch' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const restaurant = owner.restaurants[0];
    if (!restaurant) {
      throw new UnauthorizedError('No active restaurant configured for this owner', 'NO_RESTAURANT');
    }

    const rawRefreshToken = generateRawRefreshToken();
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          ownerId: owner.id,
          tokenHash,
          familyId,
          expiresAt,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });

      await auditService.log(
        {
          actorId: owner.id,
          actorEmail: owner.email,
          action: 'AUTH_LOGIN_SUCCESS',
          entityType: 'Owner',
          entityId: owner.id,
          requestId: meta.requestId,
          afterData: { restaurantId: restaurant.id },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    const accessToken = signAccessToken({
      sub: owner.id,
      email: owner.email,
      restaurantId: restaurant.id,
      type: 'access',
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      owner: {
        id: owner.id,
        email: owner.email,
        fullName: owner.fullName,
      },
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        tamilName: restaurant.tamilName,
      },
    };
  }

  async refresh(input: RefreshTokenInput, meta: RequestMetadata): Promise<AuthTokensResponse> {
    const tokenHash = hashRefreshToken(input.refreshToken);

    const existingToken = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        owner: {
          include: {
            restaurants: {
              where: { isActive: true },
              take: 1,
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!existingToken) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    // Reuse detection: if a previously rotated/revoked token is presented, revoke the entire family
    if (existingToken.revokedAt !== null) {
      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familyId: existingToken.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await auditService.log(
          {
            actorId: existingToken.ownerId,
            actorEmail: existingToken.owner.email,
            action: 'AUTH_TOKEN_REUSE_DETECTED',
            entityType: 'RefreshToken',
            entityId: existingToken.id,
            requestId: meta.requestId,
            afterData: { familyId: existingToken.familyId },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          tx,
        );
      });
      throw new UnauthorizedError(
        'Refresh token has been revoked. Please log in again.',
        'TOKEN_REUSE_DETECTED',
      );
    }

    if (existingToken.expiresAt <= new Date()) {
      throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }

    if (!existingToken.owner.isActive) {
      throw new UnauthorizedError('Owner account is inactive', 'OWNER_INACTIVE');
    }

    const restaurant = existingToken.owner.restaurants[0];
    if (!restaurant) {
      throw new UnauthorizedError('No active restaurant configured', 'NO_RESTAURANT');
    }

    const newRawRefreshToken = generateRawRefreshToken();
    const newTokenHash = hashRefreshToken(newRawRefreshToken);
    const newExpiresAt = new Date(
      Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    );

    await prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          ownerId: existingToken.ownerId,
          tokenHash: newTokenHash,
          familyId: existingToken.familyId,
          expiresAt: newExpiresAt,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });

      await tx.refreshToken.update({
        where: { id: existingToken.id },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: created.id,
        },
      });

      await auditService.log(
        {
          actorId: existingToken.ownerId,
          actorEmail: existingToken.owner.email,
          action: 'AUTH_TOKEN_REFRESH',
          entityType: 'RefreshToken',
          entityId: created.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    const accessToken = signAccessToken({
      sub: existingToken.owner.id,
      email: existingToken.owner.email,
      restaurantId: restaurant.id,
      type: 'access',
    });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      owner: {
        id: existingToken.owner.id,
        email: existingToken.owner.email,
        fullName: existingToken.owner.fullName,
      },
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        tamilName: restaurant.tamilName,
      },
    };
  }

  async logout(input: LogoutInput, meta: RequestMetadata): Promise<void> {
    const tokenHash = hashRefreshToken(input.refreshToken);
    const existingToken = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { owner: true },
    });

    if (!existingToken || existingToken.revokedAt !== null) {
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.refreshToken.update({
        where: { id: existingToken.id },
        data: { revokedAt: new Date() },
      });

      await auditService.log(
        {
          actorId: existingToken.ownerId,
          actorEmail: existingToken.owner.email,
          action: 'AUTH_LOGOUT',
          entityType: 'RefreshToken',
          entityId: existingToken.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });
  }

  async getProfile(ownerId: string, restaurantId: string) {
    const [owner, restaurant] = await Promise.all([
      prisma.owner.findUnique({
        where: { id: ownerId },
        select: { id: true, email: true, fullName: true, isActive: true, createdAt: true },
      }),
      prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: { id: true, name: true, tamilName: true, address: true, phone: true, isActive: true },
      }),
    ]);

    if (!owner || !owner.isActive || !restaurant) {
      throw new UnauthorizedError('Owner or restaurant not found', 'INVALID_SESSION');
    }

    return { owner, restaurant };
  }
}

export const authService = new AuthService();

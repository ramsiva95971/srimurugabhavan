import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedError } from '../../src/common/errors/app-error';
import { prisma } from '../../src/database/prisma';

// Ensure env vars exist before importing authService
process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-must-be-at-least-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-must-be-at-least-32-characters';

import { authService } from '../../src/modules/auth/auth.service';

vi.mock('../../src/database/prisma', () => {
  const mockTx = {
    refreshToken: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  };

  return {
    prisma: {
      owner: { findUnique: vi.fn() },
      refreshToken: { findUnique: vi.fn() },
      auditLog: { create: vi.fn() },
      $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
      __mockTx: mockTx,
    },
  };
});

describe('AuthService security & refresh token rotation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects login when password does not match', async () => {
    const hash = await bcrypt.hash('CorrectPassword!123', 4);
    vi.mocked(prisma.owner.findUnique).mockResolvedValue({
      id: 'owner-1',
      email: 'owner@srimurugabhavan.local',
      passwordHash: hash,
      fullName: 'Owner',
      isActive: true,
      restaurants: [{ id: 'rest-1', name: 'Sri Murugabhavan', tamilName: null }],
    } as never);

    await expect(
      authService.login(
        { email: 'owner@srimurugabhavan.local', password: 'WrongPassword' },
        { requestId: 'req-1' },
      ),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('rotates refresh token on valid refresh request', async () => {
    const mockTx = (
      prisma as unknown as {
        __mockTx: {
          refreshToken: {
            create: ReturnType<typeof vi.fn>;
            update: ReturnType<typeof vi.fn>;
          };
          auditLog: { create: ReturnType<typeof vi.fn> };
        };
      }
    ).__mockTx;

    vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue({
      id: 'rt-old',
      ownerId: 'owner-1',
      familyId: 'fam-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      owner: {
        id: 'owner-1',
        email: 'owner@srimurugabhavan.local',
        fullName: 'Owner',
        isActive: true,
        restaurants: [{ id: 'rest-1', name: 'Sri Murugabhavan', tamilName: null }],
      },
    } as never);

    mockTx.refreshToken.create.mockResolvedValue({ id: 'rt-new' });

    const result = await authService.refresh(
      { refreshToken: 'a'.repeat(40) },
      { requestId: 'req-2' },
    );

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(mockTx.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(mockTx.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rt-old' },
        data: expect.objectContaining({ replacedByTokenId: 'rt-new' }),
      }),
    );
  });

  it('revokes entire token family when a revoked refresh token is reused', async () => {
    const mockTx = (
      prisma as unknown as {
        __mockTx: {
          refreshToken: { updateMany: ReturnType<typeof vi.fn> };
          auditLog: { create: ReturnType<typeof vi.fn> };
        };
      }
    ).__mockTx;

    vi.mocked(prisma.refreshToken.findUnique).mockResolvedValue({
      id: 'rt-reused',
      ownerId: 'owner-1',
      familyId: 'fam-compromised',
      revokedAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 60_000),
      owner: {
        id: 'owner-1',
        email: 'owner@srimurugabhavan.local',
        isActive: true,
        restaurants: [{ id: 'rest-1', name: 'Sri Murugabhavan', tamilName: null }],
      },
    } as never);

    await expect(
      authService.refresh({ refreshToken: 'a'.repeat(40) }, { requestId: 'req-3' }),
    ).rejects.toThrow('Refresh token has been revoked');

    expect(mockTx.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { familyId: 'fam-compromised', revokedAt: null },
      }),
    );
  });
});

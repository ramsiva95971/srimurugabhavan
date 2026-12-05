import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import type { CreateAuditLogInput } from './audit.types';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'accessToken',
  'refreshToken',
  'tokenHash',
  'token_hash',
  'secret',
]);

function sanitizeAuditPayload(data: unknown): Prisma.InputJsonValue | undefined {
  if (data === undefined || data === null) {
    return undefined;
  }

  const redact = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(redact);
    }
    if (value && typeof value === 'object') {
      if (value instanceof Date) {
        return value.toISOString();
      }
      if (value instanceof Prisma.Decimal) {
        return value.toString();
      }
      const result: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value)) {
        if (SENSITIVE_KEYS.has(key)) {
          result[key] = '[REDACTED]';
        } else {
          result[key] = redact(val);
        }
      }
      return result;
    }
    return value;
  };

  return redact(data) as Prisma.InputJsonValue;
}

export class AuditService {
  async log(
    input: CreateAuditLogInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? prisma;
    await client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        requestId: input.requestId ?? null,
        beforeData: sanitizeAuditPayload(input.beforeData),
        afterData: sanitizeAuditPayload(input.afterData),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }
}

export const auditService = new AuditService();

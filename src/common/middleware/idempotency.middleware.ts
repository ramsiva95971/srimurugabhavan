import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { ConflictError, ValidationError } from '../errors/app-error';

const IDEMPOTENCY_HEADER = 'idempotency-key';
const IDEMPOTENCY_TTL_HOURS = 24;
/** responseStatus value marking a key whose first request is still running. */
const PENDING_STATUS = 0;
const PENDING_STALE_MS = 2 * 60 * 1000;

function hashPayload(body: unknown): string {
  const serialized = JSON.stringify(body ?? {});
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

/**
 * Provides idempotency protection for state-changing POST endpoints.
 * Clients (especially mobile PWAs on intermittent networks) may pass an
 * `Idempotency-Key` header. Replaying the same key with the same payload
 * returns the original stored response without re-executing the handler.
 */
export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rawKey = req.header(IDEMPOTENCY_HEADER);
  if (!rawKey) {
    next();
    return;
  }

  const key = rawKey.trim();
  if (key.length === 0 || key.length > 128) {
    next(new ValidationError('Idempotency-Key header must be between 1 and 128 characters'));
    return;
  }

  const requestHash = hashPayload(req.body);
  const rawScopedKey = `${req.auth?.ownerId ?? 'anon'}:${req.method}:${req.baseUrl}${req.path}:${key}`;
  const scopedKey = crypto.createHash('sha256').update(rawScopedKey).digest('hex');

  void (async () => {
    try {
      const replayed = await replayIfKnown(scopedKey, requestHash, res);
      if (replayed) return;

      // Reserve the key BEFORE running the handler. Previously the key was only written
      // after the response, so a client retry that arrived while the first request was
      // still running executed twice (duplicate expense / payment).
      const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_HOURS * 60 * 60 * 1000);
      // skipDuplicates turns the "same key, concurrent request" race into count === 0
      // instead of a logged unique-constraint error.
      const reserved = await prisma.idempotencyKey.createMany({
        data: [
          {
            key: scopedKey,
            method: req.method,
            path: `${req.baseUrl}${req.path}`,
            requestHash,
            responseStatus: PENDING_STATUS,
            responseBody: {},
            expiresAt,
          },
        ],
        skipDuplicates: true,
      });
      if (reserved.count === 0) {
        // Lost the race to a concurrent request with the same key.
        if (await replayIfKnown(scopedKey, requestHash, res)) return;
        throw new ConflictError(
          'This request is already being processed. Please wait a moment.',
          'IDEMPOTENCY_IN_PROGRESS',
        );
      }

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          void prisma.idempotencyKey
            .update({
              where: { key: scopedKey },
              data: {
                responseStatus: res.statusCode,
                responseBody: body as Prisma.InputJsonValue,
              },
            })
            .catch(() => undefined);
        } else {
          // Failed requests release the key so the client can correct and retry.
          void prisma.idempotencyKey.delete({ where: { key: scopedKey } }).catch(() => undefined);
        }
        return originalJson(body);
      }) as Response['json'];

      next();
    } catch (error) {
      next(error);
    }
  })();
}

/**
 * Replays a completed response for a known key. Returns true when the request was
 * answered (replay, payload mismatch, or still in progress) and must not run again.
 */
async function replayIfKnown(scopedKey: string, requestHash: string, res: Response) {
  const existing = await prisma.idempotencyKey.findUnique({ where: { key: scopedKey } });
  if (!existing) return false;

  const pendingIsStale =
    existing.responseStatus === PENDING_STATUS &&
    Date.now() - existing.createdAt.getTime() > PENDING_STALE_MS;

  // A reservation left behind by a crashed request must not block the key for 24 hours.
  if (existing.expiresAt <= new Date() || pendingIsStale) {
    await prisma.idempotencyKey.delete({ where: { id: existing.id } }).catch(() => undefined);
    return false;
  }

  if (existing.requestHash !== requestHash) {
    throw new ConflictError(
      'Idempotency-Key was already used with a different request payload',
      'IDEMPOTENCY_PAYLOAD_MISMATCH',
    );
  }

  if (existing.responseStatus === PENDING_STATUS) {
    throw new ConflictError(
      'This request is already being processed. Please wait a moment.',
      'IDEMPOTENCY_IN_PROGRESS',
    );
  }

  res.setHeader('X-Idempotent-Replay', 'true');
  res.status(existing.responseStatus).json(existing.responseBody);
  return true;
}

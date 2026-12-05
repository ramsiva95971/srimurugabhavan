import type { Request } from 'express';

export interface ActorContext {
  ownerId: string;
  email: string;
  restaurantId: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export function extractActorContext(req: Request): ActorContext {
  return {
    ownerId: req.auth!.ownerId,
    email: req.auth!.email,
    restaurantId: req.auth!.restaurantId,
    requestId: req.requestId,
    ipAddress: req.ip,
    userAgent: req.header('user-agent'),
  };
}

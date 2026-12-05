import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../common/errors/app-error';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { validateRequest } from '../../common/middleware/validate.middleware';
import { sendSuccess } from '../../common/utils/response';

export type VisionRole = 'STAFF' | 'CUSTOMER';
export type VisionZone = 'ENTRANCE' | 'COUNTER' | 'DINING' | 'KITCHEN' | 'WASH';

export interface VisionTrack {
  id: string;
  label?: string;
  role: VisionRole;
  zone: VisionZone;
  activity: string;
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
}

const visionUpdateSchema = z.object({
  visitorsToday: z.coerce.number().int().min(0).default(0),
  tracks: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().max(40).optional(),
        role: z.enum(['STAFF', 'CUSTOMER']),
        zone: z.enum(['ENTRANCE', 'COUNTER', 'DINING', 'KITCHEN', 'WASH']),
        activity: z.string().min(1).max(60),
        x: z.coerce.number().min(0).max(100),
        y: z.coerce.number().min(0).max(100),
      }),
    )
    .max(100),
});

let latestState: {
  lastUpdatedMs: number | null;
  visitorsToday: number;
  tracks: VisionTrack[];
} = {
  lastUpdatedMs: null,
  visitorsToday: 0,
  tracks: [],
};

function visionIngestAuth(req: Request, res: Response, next: NextFunction): void {
  const configuredKey = env.VISION_INGEST_KEY?.trim();
  const headerKey = req.header('x-vision-key')?.trim();
  if (configuredKey && headerKey && headerKey === configuredKey) {
    next();
    return;
  }
  if (req.header('authorization')) {
    void authMiddleware(req, res, next);
    return;
  }
  next(new UnauthorizedError('Valid JWT or x-vision-key header required', 'VISION_UNAUTHORIZED'));
}

const router = Router();

router.get('/state', authMiddleware, (req: Request, res: Response) => {
  const now = Date.now();
  const isLive = Boolean(latestState.lastUpdatedMs && now - latestState.lastUpdatedMs < 10_000);
  sendSuccess(req, res, {
    isLive,
    lastUpdatedAt: latestState.lastUpdatedMs ? new Date(latestState.lastUpdatedMs).toISOString() : null,
    visitorsToday: latestState.visitorsToday,
    tracks: isLive ? latestState.tracks : [],
  });
});

router.post(
  '/update',
  visionIngestAuth,
  validateRequest({ body: visionUpdateSchema }),
  (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof visionUpdateSchema>;
    latestState = {
      lastUpdatedMs: Date.now(),
      visitorsToday: body.visitorsToday,
      tracks: body.tracks,
    };
    sendSuccess(req, res, { received: body.tracks.length });
  },
);

export const visionRoutes = router;

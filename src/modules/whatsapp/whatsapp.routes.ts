import { Router, type NextFunction, type Request, type Response } from 'express';
import { authMiddleware } from '../../common/middleware/auth.middleware';
import { extractActorContext } from '../../common/types/actor';
import { sendSuccess } from '../../common/utils/response';
import { whatsappService } from './whatsapp.service';

const router = Router();
router.use(authMiddleware);

router.get('/preview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actor = extractActorContext(req);
    const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
    const summary = await whatsappService.buildDailySummary(actor.restaurantId, dateParam);
    sendSuccess(req, res, summary);
  } catch (error) {
    next(error);
  }
});

function maskToken(token: string): string {
  if (!token || token.startsWith('your_meta_')) return '';
  if (token.length <= 8) return '••••••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

router.get('/config', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cfg = whatsappService.getConfig();
    const verification = await whatsappService.verifyConnection();
    sendSuccess(req, res, {
      phoneNumberId: cfg.phoneNumberId.startsWith('your_meta_') ? '' : cfg.phoneNumberId,
      recipientPhone: cfg.recipientPhone,
      templateName: cfg.templateName,
      dailyTime: cfg.dailyTime,
      hasAccessToken: Boolean(cfg.accessToken && !cfg.accessToken.startsWith('your_meta_')),
      accessTokenMasked: maskToken(cfg.accessToken),
      verification,
    });
  } catch (error) {
    next(error);
  }
});

router.put('/config', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = (req.body ?? {}) as {
      accessToken?: string;
      phoneNumberId?: string;
      recipientPhone?: string;
      templateName?: string;
      dailyTime?: string;
    };
    const saved = whatsappService.saveConfig({
      ...(typeof body.accessToken === 'string' && body.accessToken.trim()
        ? { accessToken: body.accessToken.trim() }
        : {}),
      ...(typeof body.phoneNumberId === 'string' ? { phoneNumberId: body.phoneNumberId } : {}),
      ...(typeof body.recipientPhone === 'string' ? { recipientPhone: body.recipientPhone } : {}),
      ...(typeof body.templateName === 'string' ? { templateName: body.templateName } : {}),
      ...(typeof body.dailyTime === 'string' ? { dailyTime: body.dailyTime } : {}),
    });
    const verification = await whatsappService.verifyConnection();
    sendSuccess(req, res, {
      phoneNumberId: saved.phoneNumberId,
      recipientPhone: saved.recipientPhone,
      templateName: saved.templateName,
      dailyTime: saved.dailyTime,
      hasAccessToken: Boolean(saved.accessToken && !saved.accessToken.startsWith('your_meta_')),
      accessTokenMasked: maskToken(saved.accessToken),
      verification,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/verify', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const verification = await whatsappService.verifyConnection();
    sendSuccess(req, res, verification);
  } catch (error) {
    next(error);
  }
});

router.post('/send-test', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actor = extractActorContext(req);
    const dateParam =
      typeof req.body?.date === 'string' ? (req.body.date as string) : undefined;
    const toPhone =
      typeof req.body?.toPhone === 'string' ? (req.body.toPhone as string) : undefined;
    const summary = await whatsappService.buildDailySummary(actor.restaurantId, dateParam);
    const sent = await whatsappService.sendWhatsAppText(summary.text, toPhone);
    sendSuccess(req, res, { ...sent, dateIso: summary.dateIso });
  } catch (error) {
    next(error);
  }
});

export const whatsappRoutes = router;

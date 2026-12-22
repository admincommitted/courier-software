import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { trackingService } from './tracking.service';
import type { ManualEventBody } from './tracking.validation';

export async function addEvent(req: Request, res: Response) {
  const b = req.valid.body as ManualEventBody;
  const event = await trackingService.addEvent(req.params.id as string, { ...b, eventAt: b.eventAt ?? new Date(), source: 'MANUAL', createdById: authUser(req).id });
  res.status(HttpStatus.CREATED);
  if (event) res.json(event);
  else res.send(); // duplicate event: empty body, as before
}

export async function sync(_req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await trackingService.syncAll());
}

export async function publicTrack(req: Request, res: Response) {
  res.json(await trackingService.publicTrack(req.params.awbNo as string));
}

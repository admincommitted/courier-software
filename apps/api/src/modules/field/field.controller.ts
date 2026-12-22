import type { Request, Response } from 'express';
import { authUser } from '../../middlewares/auth.middleware';
import { fieldService } from './field.service';

/** The field app's work list: my pickups and deliveries (no extra permission: always the caller's own). */
export async function work(req: Request, res: Response) {
  res.json(await fieldService.work(authUser(req)));
}

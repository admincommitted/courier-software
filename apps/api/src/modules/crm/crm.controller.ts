import type { Request, Response } from 'express';
import { authUser } from '../../middlewares/auth.middleware';
import { crmService } from './crm.service';

export async function summary(req: Request, res: Response) {
  res.json(await crmService.summary(authUser(req)));
}

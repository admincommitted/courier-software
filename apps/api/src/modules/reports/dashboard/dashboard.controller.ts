import type { Request, Response } from 'express';
import { authUser } from '../../../middlewares/auth.middleware';
import { dashboardService } from './dashboard.service';
import type { DashboardQuery } from './dashboard.validation';

export async function summary(req: Request, res: Response) {
  res.json(await dashboardService.summary(req.valid.query as DashboardQuery, authUser(req)));
}

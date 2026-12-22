import type { Request, Response } from 'express';
import { authUser } from '../../middlewares/auth.middleware';
import { auditService } from './audit.service';
import type { LogQuery } from './audit.validation';

export async function list(req: Request, res: Response) {
  res.json(await auditService.list(req.valid.query as LogQuery));
}

export async function options(_req: Request, res: Response) {
  res.json(await auditService.options());
}

export async function exportCsv(req: Request, res: Response) {
  const text = await auditService.csv(req.valid.query as LogQuery);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="audit-log.csv"');
  res.send('\uFEFF' + text);
}

/** History of one record. Needs "<module>:history" (or audit:view); checked in the service. */
export async function record(req: Request, res: Response) {
  res.json(await auditService.record(req.params.entity as string, req.params.id as string, authUser(req)));
}

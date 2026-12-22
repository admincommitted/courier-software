import type { Request, Response } from 'express';
import { sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { fixedReportsService } from './fixed-reports.service';
import type { FixedReportQuery } from './fixed-reports.validation';

export async function list(req: Request, res: Response) {
  res.json(fixedReportsService.list(authUser(req)));
}

export async function run(req: Request, res: Response) {
  res.json(await fixedReportsService.run(req.params.key as string, req.valid.query as FixedReportQuery, authUser(req)));
}

/** All rows (up to the export limit), with a totals line when any column has a total. */
export async function exportCsv(req: Request, res: Response) {
  const key = req.params.key as string;
  const out = await fixedReportsService.run(key, req.valid.query as FixedReportQuery, authUser(req), true);
  const rows: unknown[][] = [out.columns.map((c) => c.label), ...out.rows];
  if (out.totals.some((t) => t !== null)) rows.push(out.totals.map((t, i) => (i === 0 && t === null ? 'Total' : (t ?? ''))));
  sendCsv(res, `${key}.csv`, rows);
}

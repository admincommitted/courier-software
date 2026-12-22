import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { shipmentsService } from '../../shipments/shipments.service';
import { reportBuilderService } from './report-builder.service';
import type { RunQuery, SaveReportBody } from './report-builder.validation';

type RunOut = Awaited<ReturnType<typeof reportBuilderService.run>>;

/** Header line of column labels, then the rows. The file name keeps letters, digits, _ and - only. */
const sendReportCsv = (res: Response, name: string, out: RunOut) =>
  sendCsv(res, `${name.replace(/[^A-Za-z0-9_-]+/g, '-')}.csv`, [out.columns.map((c) => c.label), ...out.rows]);

// ---- staff

export async function catalog(req: Request, res: Response) {
  res.json(await reportBuilderService.catalog(authUser(req)));
}

export async function list(req: Request, res: Response) {
  res.json(await reportBuilderService.list(authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await reportBuilderService.get(req.params.id as string));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await reportBuilderService.save(req.valid.body as SaveReportBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await reportBuilderService.update(req.params.id as string, req.valid.body as SaveReportBody, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  res.json(await reportBuilderService.remove(req.params.id as string, authUser(req)));
}

export async function run(req: Request, res: Response) {
  const u = authUser(req);
  res.json(await reportBuilderService.run(req.params.id as string, req.valid.query as RunQuery, u, shipmentsService.hubScope(u)));
}

export async function runCsv(req: Request, res: Response) {
  const u = authUser(req);
  const q = req.valid.query as RunQuery;
  const out = await reportBuilderService.run(req.params.id as string, q, u, shipmentsService.hubScope(u), false, true);
  sendReportCsv(res, `${out.report.name}-${q.from}-to-${q.to}`, out);
}

// ---- customer portal: reports marked "Is customer portal active", only their own AWBs

export async function portalList(_req: Request, res: Response) {
  res.json(await reportBuilderService.portalList());
}

export async function portalRun(req: Request, res: Response) {
  const u = authUser(req);
  const q = req.valid.query as RunQuery;
  res.json(await reportBuilderService.run(req.params.id as string, { ...q, customerId: undefined }, u, { customerId: u.customerId! }, true));
}

export async function portalRunCsv(req: Request, res: Response) {
  const u = authUser(req);
  const q = req.valid.query as RunQuery;
  const out = await reportBuilderService.run(req.params.id as string, { ...q, customerId: undefined }, u, { customerId: u.customerId! }, true, true);
  sendReportCsv(res, `${out.report.name}-${q.from}-to-${q.to}`, out);
}

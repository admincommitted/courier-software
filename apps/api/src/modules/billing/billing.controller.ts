import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { autoInvoiceService, billingService } from './billing.service';
import type { AutoRunBody, BillingSettingsBody, DeletedQuery } from './billing.validation';

export async function getSettings(req: Request, res: Response) {
  res.json(await billingService.settings(req.params.id as string));
}

export async function saveSettings(req: Request, res: Response) {
  res.json(await billingService.save(req.params.id as string, req.valid.body as BillingSettingsBody, authUser(req)));
}

/** Runs auto invoicing now (normally hourly). */
export async function autoRun(req: Request, res: Response) {
  const b = req.valid.body as AutoRunBody;
  res.status(HttpStatus.CREATED).json({ results: await autoInvoiceService.run(b.today, authUser(req)) });
}

export async function deletedRecords(req: Request, res: Response) {
  res.json({ rows: await billingService.deleted(req.valid.query as DeletedQuery) });
}

export async function deletedRecordsCsv(req: Request, res: Response) {
  sendCsv(res, 'deleted-records.csv', await billingService.deletedCsvRows(req.valid.query as DeletedQuery));
}

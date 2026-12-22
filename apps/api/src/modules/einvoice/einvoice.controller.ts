import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { eInvoiceService, kindOf } from './einvoice.service';
import type { BulkGenerateBody, CancelIrnBody, EInvoiceSettings, RegisterQuery } from './einvoice.validation';

export async function register(req: Request, res: Response) {
  res.json(await eInvoiceService.register(req.valid.query as RegisterQuery));
}

export async function settings(req: Request, res: Response) {
  res.json(await eInvoiceService.getSettings(req.params.companyId as string));
}

export async function saveSettings(req: Request, res: Response) {
  res.json(await eInvoiceService.saveSettings(req.params.companyId as string, req.valid.body as EInvoiceSettings, authUser(req)));
}

export async function status(req: Request, res: Response) {
  res.json(await eInvoiceService.status(kindOf(req.params.kind as string), req.params.id as string));
}

export async function generate(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await eInvoiceService.generate(kindOf(req.params.kind as string), req.params.id as string, authUser(req)));
}

export async function cancel(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await eInvoiceService.cancel(kindOf(req.params.kind as string), req.params.id as string, req.valid.body as CancelIrnBody, authUser(req)));
}

/** Generate IRNs for many pending documents; each result says OK or why not. */
export async function bulkGenerate(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await eInvoiceService.bulkGenerate(req.valid.body as BulkGenerateBody, authUser(req)));
}

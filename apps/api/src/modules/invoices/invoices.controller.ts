import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { invoicesService } from './invoices.service';
import type { CreateInvoiceBody, ListInvoicesQuery, LockAllBody, PeriodBody, PrintQuery, ReasonBody } from './invoices.validation';

export async function list(req: Request, res: Response) {
  res.json(await invoicesService.list(req.valid.query as ListInvoicesQuery));
}

export async function preview(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.preview(req.valid.body as PeriodBody));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.create(req.valid.body as CreateInvoiceBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await invoicesService.get(req.params.id as string));
}

/** Printable invoice page (HTML). */
export async function print(req: Request, res: Response) {
  const html = await invoicesService.printHtml(req.params.id as string, (req.valid.query as PrintQuery).layout);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
}

export async function lockAll(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.lockAll(req.valid.body as LockAllBody, authUser(req)));
}

export async function lock(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.setLock(req.params.id as string, true, undefined, authUser(req)));
}

export async function unlock(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.setLock(req.params.id as string, false, (req.valid.body as ReasonBody).reason, authUser(req)));
}

export async function cancel(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await invoicesService.cancel(req.params.id as string, (req.valid.body as ReasonBody).reason, authUser(req)));
}

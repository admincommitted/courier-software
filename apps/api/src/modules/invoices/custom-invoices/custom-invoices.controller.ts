import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import type { CustomInvoiceBody } from './custom-invoices.validation';
import { customInvoicesService } from './custom-invoices.service';

export function catalog(_req: Request, res: Response) {
  res.json(customInvoicesService.catalog());
}

export async function list(_req: Request, res: Response) {
  res.json(await customInvoicesService.list());
}

export async function get(req: Request, res: Response) {
  res.json(await customInvoicesService.get(req.params.id as string));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customInvoicesService.create(req.valid.body as CustomInvoiceBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await customInvoicesService.update(req.params.id as string, req.valid.body as CustomInvoiceBody, authUser(req)));
}

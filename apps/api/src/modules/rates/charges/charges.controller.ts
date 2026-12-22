import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { chargesService } from './charges.service';
import type { ChargeMasterBody, SalesBillingPreviewBody, UpdateChargeMasterBody } from './charges.validation';

export async function list(_req: Request, res: Response) {
  res.json(await chargesService.list());
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await chargesService.create(req.valid.body as ChargeMasterBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await chargesService.update(req.params.id as string, req.valid.body as UpdateChargeMasterBody, authUser(req)));
}

export async function loadDefaults(_req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await chargesService.loadDefaults());
}

export function preview(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(chargesService.preview(req.valid.body as SalesBillingPreviewBody));
}

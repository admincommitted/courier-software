import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { vendorComparisonsService } from './vendor-comparisons.service';
import type { ComparisonBody, ListComparisonsQuery } from './vendor-comparisons.validation';

export async function list(req: Request, res: Response) {
  res.json(await vendorComparisonsService.list(req.valid.query as ListComparisonsQuery));
}

export async function get(req: Request, res: Response) {
  res.json(await vendorComparisonsService.get(req.params.id as string));
}

export async function exportCsv(req: Request, res: Response) {
  const f = await vendorComparisonsService.exportRows(req.params.id as string);
  sendCsv(res, f.name, f.rows);
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await vendorComparisonsService.create(req.valid.body as ComparisonBody, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  res.json(await vendorComparisonsService.remove(req.params.id as string, authUser(req)));
}

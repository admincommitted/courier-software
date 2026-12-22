import type { Request, Response } from 'express';
import { authUser } from '../../../middlewares/auth.middleware';
import { weightBagsService } from './weight-bags.service';
import type { BagWeightsBody, ListWeightBagsQuery } from './weight-bags.validation';

export async function list(req: Request, res: Response) {
  res.json(await weightBagsService.list(req.valid.query as ListWeightBagsQuery, authUser(req)));
}

export async function bags(req: Request, res: Response) {
  res.json(await weightBagsService.bags(req.params.manifestId as string));
}

export async function save(req: Request, res: Response) {
  res.json(await weightBagsService.save(req.params.manifestId as string, req.valid.body as BagWeightsBody, authUser(req)));
}

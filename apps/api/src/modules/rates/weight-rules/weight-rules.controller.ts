import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { weightRulesService } from './weight-rules.service';
import type { ListWeightRulesQuery, WeightRuleBody } from './weight-rules.validation';

export async function list(req: Request, res: Response) {
  res.json(await weightRulesService.list(req.valid.query as ListWeightRulesQuery));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await weightRulesService.create(req.valid.body as WeightRuleBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await weightRulesService.update(req.params.id as string, req.valid.body as WeightRuleBody, authUser(req)));
}

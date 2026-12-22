import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { masterEventsService } from './master-events.service';
import type { ListMasterEventsQuery, MasterEventBody } from './master-events.validation';

export async function list(req: Request, res: Response) {
  res.json(await masterEventsService.list((req.valid.query as ListMasterEventsQuery).masterNo));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await masterEventsService.create(req.valid.body as MasterEventBody, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  res.json(await masterEventsService.remove(req.params.id as string, authUser(req)));
}

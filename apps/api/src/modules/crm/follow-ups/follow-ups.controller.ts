import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { followUpsService } from './follow-ups.service';
import type { FollowUpCreateBody, FollowUpDoneBody, FollowUpListQuery } from './follow-ups.validation';

export async function list(req: Request, res: Response) {
  res.json(await followUpsService.list(req.valid.query as FollowUpListQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await followUpsService.create(req.valid.body as FollowUpCreateBody, authUser(req)));
}

export async function done(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await followUpsService.done(req.params.id as string, req.valid.body as FollowUpDoneBody, authUser(req)));
}

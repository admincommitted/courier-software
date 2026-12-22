import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { ticketsService } from './tickets.service';
import type { TicketCommentBody, TicketCreateBody, TicketListQuery, TicketUpdateBody } from './tickets.validation';

export async function list(req: Request, res: Response) {
  res.json(await ticketsService.list(req.valid.query as TicketListQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ticketsService.create(req.valid.body as TicketCreateBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await ticketsService.get(req.params.id as string, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await ticketsService.update(req.params.id as string, req.valid.body as TicketUpdateBody, authUser(req)));
}

export async function comment(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ticketsService.comment(req.params.id as string, req.valid.body as TicketCommentBody, authUser(req)));
}

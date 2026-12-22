import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { tasksService } from './tasks.service';
import type { TaskCreateBody, TaskListQuery, TaskUpdateBody } from './tasks.validation';

export async function list(req: Request, res: Response) {
  res.json(await tasksService.list(req.valid.query as TaskListQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await tasksService.create(req.valid.body as TaskCreateBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await tasksService.update(req.params.id as string, req.valid.body as TaskUpdateBody, authUser(req)));
}

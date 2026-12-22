import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { rolesService } from './roles.service';
import type { RoleBody, UpdateRoleBody } from './roles.validation';

export async function list(_req: Request, res: Response) {
  res.json(await rolesService.list());
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await rolesService.create(req.valid.body as RoleBody));
}

export async function update(req: Request, res: Response) {
  res.json(await rolesService.update(req.params.id as string, req.valid.body as UpdateRoleBody, authUser(req)));
}

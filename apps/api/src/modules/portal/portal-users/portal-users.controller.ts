import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { portalUsersService } from './portal-users.service';
import type { PortalUserBody, UpdatePortalUserBody } from './portal-users.validation';

export async function list(req: Request, res: Response) {
  res.json(await portalUsersService.list(req.params.customerId as string));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalUsersService.create(req.params.customerId as string, req.valid.body as PortalUserBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await portalUsersService.update(req.params.customerId as string, req.params.userId as string, req.valid.body as UpdatePortalUserBody, authUser(req)));
}

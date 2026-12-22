import type { Request, Response } from 'express';
import { authUser } from '../../middlewares/auth.middleware';
import { carriersService } from './carriers.service';
import type { MappingUpdateBody } from './carriers.validation';

export async function mapping(_req: Request, res: Response) {
  res.json(await carriersService.mapping());
}

export async function updateMapping(req: Request, res: Response) {
  res.json(await carriersService.updateMapping(req.params.id as string, req.valid.body as MappingUpdateBody, authUser(req)));
}

/** Answers 200 (not 201): it only tests the connection. */
export async function test(req: Request, res: Response) {
  res.json(await carriersService.test(req.params.id as string));
}

export function list(_req: Request, res: Response) {
  res.json(carriersService.adapters());
}

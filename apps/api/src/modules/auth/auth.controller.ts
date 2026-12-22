import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { authService } from './auth.service';
import type { LoginBody } from './auth.validation';

export async function login(req: Request, res: Response) {
  const { email, password } = req.valid.body as LoginBody;
  res.status(HttpStatus.CREATED).json(await authService.login(email, password));
}

export async function logout(req: Request, res: Response) {
  await authService.logout(authUser(req).id);
  res.status(HttpStatus.CREATED).json({ ok: true });
}

export function me(req: Request, res: Response) {
  res.json(authUser(req));
}

export function permissions(_req: Request, res: Response) {
  res.json(authService.permissionCatalogue());
}

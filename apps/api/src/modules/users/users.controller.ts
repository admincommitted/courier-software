import type { Request, Response } from 'express';
import { BadRequestError, HttpStatus, sendCsv, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { usersService } from './users.service';
import type { CreateUserBody, ListUsersQuery, UpdateUserBody, UserFileParams } from './users.validation';

export async function list(req: Request, res: Response) {
  res.json(await usersService.list(req.valid.query as ListUsersQuery));
}

export async function exportCsv(req: Request, res: Response) {
  sendCsv(res, 'users.csv', await usersService.exportRows(req.valid.query as ListUsersQuery));
}

export async function permissionsCsv(req: Request, res: Response) {
  sendCsv(res, 'user-permissions.csv', await usersService.permissionRows(req.valid.query as ListUsersQuery));
}

export async function get(req: Request, res: Response) {
  res.json(await usersService.get(req.params.id as string));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await usersService.create(req.valid.body as CreateUserBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await usersService.update(req.params.id as string, req.valid.body as UpdateUserBody, authUser(req)));
}

export async function uploadFile(req: Request, res: Response) {
  const { id, kind } = req.valid.params as UserFileParams;
  if (!req.file) throw new BadRequestError('Attach a file (field name "file")');
  res.status(HttpStatus.CREATED).json(await usersService.saveFile(id, kind, req.file.buffer, authUser(req)));
}

export async function downloadFile(req: Request, res: Response) {
  const { id, kind } = req.valid.params as UserFileParams;
  const file = await usersService.readFile(id, kind);
  sendFile(res, file.data, { mime: file.mime, name: kind });
}

export async function staff(_req: Request, res: Response) {
  res.json(await usersService.staff());
}

import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { MASTER_TYPES } from '../master-types';
import type { CsvBody } from '../masters.validation';
import { simpleMastersService } from './simple-masters.service';
import type { ListQuery, RecordBody, UpdateRecordBody } from './simple-masters.validation';

const type = (req: Request) => req.params.type as string;

export function types(_req: Request, res: Response) {
  res.json(MASTER_TYPES);
}

export async function list(req: Request, res: Response) {
  res.json(await simpleMastersService.list(type(req), req.valid.query as ListQuery));
}

export async function options(req: Request, res: Response) {
  res.json(await simpleMastersService.options(type(req)));
}

export async function exportCsv(req: Request, res: Response) {
  const { d, header, rows } = await simpleMastersService.exportRows(type(req));
  sendCsv(res, `master-${d.type}.csv`, [header, ...rows]);
}

export async function importCsv(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await simpleMastersService.import(type(req), (req.valid.body as CsvBody).csv, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await simpleMastersService.create(type(req), req.valid.body as RecordBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await simpleMastersService.update(type(req), req.params.id as string, req.valid.body as UpdateRecordBody, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  res.json(await simpleMastersService.remove(type(req), req.params.id as string, authUser(req)));
}

/** Portal: popups / announcements live today for the signed-in customer. */
export async function portalAnnouncements(req: Request, res: Response) {
  res.json(await simpleMastersService.portalAnnouncements(authUser(req)));
}

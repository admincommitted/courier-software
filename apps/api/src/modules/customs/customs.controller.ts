import type { Request, Response } from 'express';
import { HttpStatus, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { customsService } from './customs.service';
import type { CreateBatchBody, CustomsSettingsBody, EntryStatusBody, FiledBody, ListEntriesQuery, SaveEntryBody } from './customs.validation';

const sendHtml = (res: Response, html: string) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
};

export async function settings(req: Request, res: Response) {
  res.json(await customsService.settings(req.params.companyId as string));
}

export async function saveSettings(req: Request, res: Response) {
  res.json(await customsService.saveSettings(req.params.companyId as string, req.valid.body as CustomsSettingsBody, authUser(req)));
}

export async function list(req: Request, res: Response) {
  res.json(await customsService.list(req.valid.query as ListEntriesQuery, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await customsService.get(req.params.awb as string, authUser(req)));
}

export async function save(req: Request, res: Response) {
  res.json(await customsService.save(req.params.awb as string, req.valid.body as SaveEntryBody, authUser(req)));
}

export async function printEntry(req: Request, res: Response) {
  sendHtml(res, await customsService.entryHtml(req.params.awb as string, authUser(req)));
}

export async function setStatus(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customsService.setStatus(req.params.id as string, req.valid.body as EntryStatusBody, authUser(req)));
}

export async function batches(_req: Request, res: Response) {
  res.json(await customsService.listBatches());
}

export async function createBatch(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customsService.createBatch(req.valid.body as CreateBatchBody, authUser(req)));
}

export async function batch(req: Request, res: Response) {
  res.json(await customsService.batch(req.params.id as string));
}

export async function removeEntry(req: Request, res: Response) {
  res.json(await customsService.removeEntry(req.params.id as string, req.params.entryId as string, authUser(req)));
}

export async function markFiled(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customsService.markFiled(req.params.id as string, req.valid.body as FiledBody, authUser(req)));
}

/** ECCS upload file of a batch (CSV). */
export async function eccsCsv(req: Request, res: Response) {
  const { name, csv } = await customsService.batchCsv(req.params.id as string);
  sendFile(res, csv, { mime: 'text/csv; charset=utf-8', name, download: true });
}

export async function printBatch(req: Request, res: Response) {
  sendHtml(res, await customsService.batchHtml(req.params.id as string));
}

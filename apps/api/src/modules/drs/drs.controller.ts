import type { Request, Response } from 'express';
import { HttpStatus, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { drsService } from './drs.service';
import type { AwbNoBody, DeliveryResultBody, DrsBody, ListDrsQuery } from './drs.validation';

export async function list(req: Request, res: Response) {
  res.json(await drsService.list(req.valid.query as ListDrsQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await drsService.create(req.valid.body as DrsBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await drsService.get(req.params.id as string, authUser(req)));
}

export async function scan(req: Request, res: Response) {
  const { awbNo } = req.valid.body as AwbNoBody;
  res.status(HttpStatus.CREATED).json(await drsService.addAwb(req.params.id as string, awbNo, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  const { awbNo } = req.valid.body as AwbNoBody;
  res.status(HttpStatus.CREATED).json(await drsService.removeAwb(req.params.id as string, awbNo, authUser(req)));
}

export async function dispatch(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await drsService.dispatch(req.params.id as string, authUser(req)));
}

export async function result(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await drsService.result(req.params.id as string, req.params.itemId as string, req.valid.body as DeliveryResultBody, authUser(req)));
}

export async function uploadPod(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await drsService.uploadPod(req.params.id as string, req.params.itemId as string, req.file, authUser(req)));
}

export async function close(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await drsService.close(req.params.id as string, authUser(req)));
}

/** POD download for an AWB (staff with awb:view). */
export async function downloadPod(req: Request, res: Response) {
  const f = await drsService.podFile(req.params.id as string, authUser(req));
  sendFile(res, f.data, { mime: f.mime, name: f.name });
}

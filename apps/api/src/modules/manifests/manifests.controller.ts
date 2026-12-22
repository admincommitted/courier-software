import type { Request, Response } from 'express';
import { HttpStatus, NotFoundError, sendCsv, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { isImageKind, manifestsService } from './manifests.service';
import type { BagNoBody, ChargeBody, ListManifestsQuery, ManifestBody, UpdateChargeBody, UpdateManifestBody } from './manifests.validation';

const id = (req: Request) => req.params.id as string;

export async function list(req: Request, res: Response) {
  res.json(await manifestsService.list(req.valid.query as ListManifestsQuery));
}

export async function billingCsv(req: Request, res: Response) {
  sendCsv(res, 'manifest-billing.csv', await manifestsService.billingRows(req.valid.query as ListManifestsQuery));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.createManifest(req.valid.body as ManifestBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await manifestsService.manifest(id(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await manifestsService.update(id(req), req.valid.body as UpdateManifestBody, authUser(req)));
}

export async function addCharge(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.addCharge(id(req), req.valid.body as ChargeBody, authUser(req)));
}

export async function updateCharge(req: Request, res: Response) {
  res.json(await manifestsService.updateCharge(id(req), req.params.cid as string, req.valid.body as UpdateChargeBody, authUser(req)));
}

export async function removeCharge(req: Request, res: Response) {
  res.json(await manifestsService.removeCharge(id(req), req.params.cid as string, authUser(req)));
}

export async function saveImage(req: Request, res: Response) {
  const kind = req.params.kind as string;
  if (!isImageKind(kind)) throw new NotFoundError('Not Found');
  res.status(HttpStatus.CREATED).json(await manifestsService.saveImage(id(req), kind, req.file, authUser(req)));
}

export async function image(req: Request, res: Response) {
  const kind = req.params.kind as string;
  if (!isImageKind(kind)) throw new NotFoundError('Not Found');
  const f = await manifestsService.image(id(req), kind);
  sendFile(res, f.data, { mime: f.mime, name: f.name });
}

export async function addBag(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.addBag(id(req), (req.valid.body as BagNoBody).bagNo));
}

export async function removeBag(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.removeBag(id(req), (req.valid.body as BagNoBody).bagNo, authUser(req)));
}

export async function close(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.close(id(req), authUser(req)));
}

export async function dispatch(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.dispatch(id(req), authUser(req)));
}

export async function reopen(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await manifestsService.reopen(id(req), authUser(req)));
}

export async function exportCsv(req: Request, res: Response) {
  const f = await manifestsService.csvRows(id(req));
  sendCsv(res, f.name, f.rows);
}

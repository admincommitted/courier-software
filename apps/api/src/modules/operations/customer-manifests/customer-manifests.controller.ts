import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { customerManifestService } from './customer-manifests.service';
import type { CreateCustomerManifestBody, ListCustomerManifestsQuery, PortalCreateCustomerManifestBody, ReceiveBody } from './customer-manifests.validation';

const id = (req: Request) => req.params.id as string;

// ---- staff

export async function list(req: Request, res: Response) {
  res.json(await customerManifestService.list(req.valid.query as ListCustomerManifestsQuery, authUser(req)));
}

export async function exportCsv(req: Request, res: Response) {
  sendCsv(res, 'customer-incoming-manifests.csv', await customerManifestService.exportRows(req.valid.query as ListCustomerManifestsQuery, authUser(req)));
}

export async function available(req: Request, res: Response) {
  res.json(await customerManifestService.available(req.params.customerId as string));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customerManifestService.create(req.valid.body as CreateCustomerManifestBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await customerManifestService.get(id(req)));
}

export async function receive(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customerManifestService.receive(id(req), req.valid.body as ReceiveBody, authUser(req)));
}

export async function receiveAll(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customerManifestService.receiveAll(id(req), authUser(req)));
}

export async function cancel(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await customerManifestService.cancel(id(req), authUser(req)));
}

// ---- customer portal (own manifests only)

export async function portalList(req: Request, res: Response) {
  const u = authUser(req);
  res.json(await customerManifestService.list(req.valid.query as ListCustomerManifestsQuery, u, u.customerId!));
}

export async function portalAvailable(req: Request, res: Response) {
  res.json(await customerManifestService.available(authUser(req).customerId!));
}

export async function portalCreate(req: Request, res: Response) {
  const u = authUser(req);
  await customerManifestService.assertPortalOpen(u.customerId!);
  const b = req.valid.body as PortalCreateCustomerManifestBody;
  res.status(HttpStatus.CREATED).json(await customerManifestService.create({ ...b, customerId: u.customerId!, hubId: null }, u));
}

export async function portalGet(req: Request, res: Response) {
  res.json(await customerManifestService.get(id(req), authUser(req).customerId!));
}

export async function portalCancel(req: Request, res: Response) {
  const u = authUser(req);
  res.status(HttpStatus.CREATED).json(await customerManifestService.cancel(id(req), u, u.customerId!));
}

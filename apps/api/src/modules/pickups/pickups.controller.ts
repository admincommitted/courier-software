import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { pickupsService } from './pickups.service';
import type { CancelPickupBody, ListPickupsQuery, PickupBody, PickupResultBody, PickupSheetBody, PickupUpdateBody, SheetRowBody } from './pickups.validation';

export async function list(req: Request, res: Response) {
  res.json(await pickupsService.list(req.valid.query as ListPickupsQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await pickupsService.create(req.valid.body as PickupBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await pickupsService.get(req.params.id as string, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await pickupsService.update(req.params.id as string, req.valid.body as PickupUpdateBody, authUser(req)));
}

export async function result(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await pickupsService.result(req.params.id as string, req.valid.body as PickupResultBody, authUser(req)));
}

export async function cancel(req: Request, res: Response) {
  const { reason } = req.valid.body as CancelPickupBody;
  res.status(HttpStatus.CREATED).json(await pickupsService.cancel(req.params.id as string, reason, authUser(req)));
}

export async function sheets(req: Request, res: Response) {
  res.json(await pickupsService.sheets(authUser(req)));
}

export async function createSheet(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await pickupsService.createSheet(req.valid.body as PickupSheetBody, authUser(req)));
}

export async function sheet(req: Request, res: Response) {
  res.json(await pickupsService.sheet(req.params.id as string, authUser(req)));
}

export async function sheetRow(req: Request, res: Response) {
  res.json(await pickupsService.sheetRow(req.params.id as string, req.params.pickupId as string, req.valid.body as SheetRowBody, authUser(req)));
}

export async function closeSheet(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await pickupsService.closeSheet(req.params.id as string, authUser(req)));
}

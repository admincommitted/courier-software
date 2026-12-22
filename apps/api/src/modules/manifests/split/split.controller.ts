import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { splitAwbService } from './split.service';
import type { SplitBody, UpdatePartBody } from './split.validation';

export async function parts(req: Request, res: Response) {
  res.json(await splitAwbService.parts(req.params.awb as string));
}

export async function split(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await splitAwbService.split(req.params.awb as string, req.valid.body as SplitBody, authUser(req)));
}

export async function unsplit(req: Request, res: Response) {
  res.json(await splitAwbService.unsplit(req.params.awb as string, authUser(req)));
}

export async function updatePart(req: Request, res: Response) {
  res.json(await splitAwbService.updatePart(req.params.awb as string, Number(req.params.partNo), req.valid.body as UpdatePartBody, authUser(req)));
}

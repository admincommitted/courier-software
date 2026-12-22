import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { bagsService } from './bags.service';
import type { CloseBagBody, CreateBagBody, ListBagsQuery, ScanBody } from './bags.validation';

export async function list(req: Request, res: Response) {
  res.json(await bagsService.list(req.valid.query as ListBagsQuery));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await bagsService.create(req.valid.body as CreateBagBody));
}

export async function get(req: Request, res: Response) {
  res.json(await bagsService.bag(req.params.id as string));
}

export async function scan(req: Request, res: Response) {
  const { awbNo } = req.valid.body as ScanBody;
  res.status(HttpStatus.CREATED).json(await bagsService.addToBag(req.params.id as string, awbNo, authUser(req)));
}

export async function remove(req: Request, res: Response) {
  const { awbNo } = req.valid.body as ScanBody;
  res.status(HttpStatus.CREATED).json(await bagsService.removeFromBag(req.params.id as string, awbNo, authUser(req)));
}

export async function close(req: Request, res: Response) {
  const { weight } = req.valid.body as CloseBagBody;
  res.status(HttpStatus.CREATED).json(await bagsService.close(req.params.id as string, weight));
}

import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { transfersService } from './transfers.service';
import type { AwbBody, CreateTransferBody, ListTransfersQuery } from './transfers.validation';

const id = (req: Request) => req.params.id as string;
const awbNo = (req: Request) => (req.valid.body as AwbBody).awbNo;

export async function list(req: Request, res: Response) {
  res.json(await transfersService.list(req.valid.query as ListTransfersQuery, authUser(req)));
}

export async function incomingAwbs(req: Request, res: Response) {
  res.json(await transfersService.incomingAwbs(authUser(req)));
}

export async function receiveAny(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.receiveAny(awbNo(req), authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.create(req.valid.body as CreateTransferBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await transfersService.get(id(req)));
}

export async function add(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.add(id(req), awbNo(req), authUser(req)));
}

export async function remove(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.remove(id(req), awbNo(req), authUser(req)));
}

export async function dispatch(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.dispatch(id(req), authUser(req)));
}

export async function receive(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.receive(id(req), awbNo(req), authUser(req)));
}

export async function closeShort(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await transfersService.closeShort(id(req), authUser(req)));
}

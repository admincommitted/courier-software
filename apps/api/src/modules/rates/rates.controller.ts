import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { ratesService } from './rates.service';
import type { ContractBody, ContractListQuery, FscBody, FscListQuery, QuoteBody, VendorCompareBody } from './rates.validation';

/** Rate calculator: one service, or every active service when serviceId is omitted. */
export async function quote(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ratesService.quote(req.valid.body as QuoteBody, authUser(req)));
}

export async function vendorCompare(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ratesService.vendorCompare(req.valid.body as VendorCompareBody));
}

export async function fscList(req: Request, res: Response) {
  res.json(await ratesService.fscList(req.valid.query as FscListQuery, authUser(req)));
}

export async function fscCreate(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ratesService.fscCreate(req.valid.body as FscBody, authUser(req)));
}

export async function fscUpdate(req: Request, res: Response) {
  res.json(await ratesService.fscUpdate(req.params.id as string, req.valid.body as FscBody, authUser(req)));
}

export async function fscDelete(req: Request, res: Response) {
  res.json(await ratesService.fscDelete(req.params.id as string, authUser(req)));
}

export async function listContracts(req: Request, res: Response) {
  res.json(await ratesService.listContracts(req.valid.query as ContractListQuery));
}

export async function getContract(req: Request, res: Response) {
  res.json(await ratesService.getContract(req.params.id as string));
}

export async function createContract(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await ratesService.createContract(req.valid.body as ContractBody, authUser(req)));
}

/** Replaces the whole contract including slabs and charges. */
export async function updateContract(req: Request, res: Response) {
  res.json(await ratesService.updateContract(req.params.id as string, req.valid.body as ContractBody, authUser(req)));
}

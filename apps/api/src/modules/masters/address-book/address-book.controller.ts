import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import type { CsvBody } from '../masters.validation';
import { addressBookService } from './address-book.service';
import type { EntryBody, PincodeBody, PincodeSearchQuery, SearchQuery, UpdateEntryBody } from './address-book.validation';

const id = (req: Request) => req.params.id as string;

export async function list(req: Request, res: Response) {
  res.json(await addressBookService.list(id(req), req.valid.query as SearchQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await addressBookService.create(id(req), req.valid.body as EntryBody, authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await addressBookService.update(id(req), req.valid.body as UpdateEntryBody, authUser(req)));
}

export async function uploadKycFile(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await addressBookService.saveKycFile(id(req), req.file?.buffer, authUser(req)));
}

export async function downloadKycFile(req: Request, res: Response) {
  const f = await addressBookService.readKycFile(id(req), authUser(req));
  res.setHeader('Content-Type', f.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.data);
}

export async function bookingInfo(req: Request, res: Response) {
  res.json(await addressBookService.bookingInfo(id(req), authUser(req)));
}

export async function lookupPincode(req: Request, res: Response) {
  res.json(await addressBookService.lookupPincode(req.params.country as string, req.params.pincode as string));
}

export async function searchPincodes(req: Request, res: Response) {
  res.json(await addressBookService.searchPincodes(req.valid.query as PincodeSearchQuery));
}

export async function upsertPincode(req: Request, res: Response) {
  res.json(await addressBookService.upsertPincode(req.valid.body as PincodeBody, authUser(req)));
}

export async function importPincodes(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await addressBookService.importPincodes((req.valid.body as CsvBody).csv, authUser(req)));
}

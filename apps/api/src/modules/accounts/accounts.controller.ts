import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { accountsService } from './accounts.service';
import type { LedgerQuery, NoteBody, NoteListQuery, OutstandingQuery, ReasonBody, ReceiptBody, ReceiptListQuery } from './accounts.validation';

// ---------- receipts ----------

export async function listReceipts(req: Request, res: Response) {
  res.json(await accountsService.listReceipts(req.valid.query as ReceiptListQuery));
}

export async function createReceipt(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await accountsService.createReceipt(req.valid.body as ReceiptBody, authUser(req)));
}

export async function getReceipt(req: Request, res: Response) {
  res.json(await accountsService.getReceipt(req.params.id as string));
}

export async function cancelReceipt(req: Request, res: Response) {
  const { reason } = req.valid.body as ReasonBody;
  res.status(HttpStatus.CREATED).json(await accountsService.cancelReceipt(req.params.id as string, reason, authUser(req)));
}

// ---------- credit / debit notes ----------

export async function listNotes(req: Request, res: Response) {
  res.json(await accountsService.listNotes(req.valid.query as NoteListQuery));
}

export async function createNote(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await accountsService.createNote(req.valid.body as NoteBody, authUser(req)));
}

export async function getNote(req: Request, res: Response) {
  res.json(await accountsService.getNote(req.params.id as string));
}

export async function cancelNote(req: Request, res: Response) {
  const { reason } = req.valid.body as ReasonBody;
  res.status(HttpStatus.CREATED).json(await accountsService.cancelNote(req.params.id as string, reason, authUser(req)));
}

// ---------- ledger / outstanding ----------

export async function outstanding(req: Request, res: Response) {
  res.json(await accountsService.outstanding(undefined, req.valid.query as OutstandingQuery));
}

export async function customerOutstanding(req: Request, res: Response) {
  res.json(await accountsService.outstanding(req.params.id as string));
}

export async function ledger(req: Request, res: Response) {
  res.json(await accountsService.ledger(req.params.id as string, req.valid.query as LedgerQuery));
}

export async function ledgerCsv(req: Request, res: Response) {
  const csv = await accountsService.ledgerCsv(req.params.id as string, req.valid.query as LedgerQuery);
  sendCsv(res, csv.name, csv.rows);
}

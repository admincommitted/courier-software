import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { financeService, type CancellableEntry } from './finance.service';
import type {
  BankBody,
  CancelBody,
  FinanceListQuery,
  OpeningBody,
  OpeningImportBody,
  RangeQuery,
  RefundBody,
  TransferBody,
  UpdateBankBody,
  VendorNoteBody,
} from './finance.validation';

/** POST /<entries>/:id/cancel for the simple entries. */
const cancelOf = (kind: CancellableEntry) => async (req: Request, res: Response) => {
  const { reason } = req.valid.body as CancelBody;
  res.status(HttpStatus.CREATED).json(await financeService.cancel(kind, req.params.id as string, reason, authUser(req)));
};

// ---------- bank accounts ----------

export async function listBanks(_req: Request, res: Response) {
  res.json(await financeService.bankAccounts());
}

export async function createBank(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.createBank(req.valid.body as BankBody, authUser(req)));
}

export async function updateBank(req: Request, res: Response) {
  res.json(await financeService.updateBank(req.params.id as string, req.valid.body as UpdateBankBody, authUser(req)));
}

export async function bankLedger(req: Request, res: Response) {
  res.json(await financeService.bankLedger(req.params.id as string, req.valid.query as RangeQuery));
}

// ---------- bank transfers ----------

export async function listTransfers(req: Request, res: Response) {
  res.json(await financeService.listTransfers(req.valid.query as FinanceListQuery));
}

export async function createTransfer(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.createTransfer(req.valid.body as TransferBody, authUser(req)));
}

export const cancelTransfer = cancelOf('bankTransfer');

// ---------- refunds ----------

export async function listRefunds(req: Request, res: Response) {
  res.json(await financeService.listRefunds(req.valid.query as FinanceListQuery));
}

export async function createRefund(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.createRefund(req.valid.body as RefundBody, authUser(req)));
}

export const cancelRefund = cancelOf('customerRefund');

// ---------- opening balances ----------

export async function listOpenings(req: Request, res: Response) {
  res.json(await financeService.listOpenings(req.valid.query as FinanceListQuery));
}

export async function createOpening(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.createOpening(req.valid.body as OpeningBody, authUser(req)));
}

export async function importOpenings(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.importOpenings((req.valid.body as OpeningImportBody).csv, authUser(req)));
}

export const cancelOpening = cancelOf('openingBalance');

// ---------- vendor notes / outstanding ----------

export async function listVendorNotes(req: Request, res: Response) {
  res.json(await financeService.listVendorNotes(req.valid.query as FinanceListQuery));
}

export async function createVendorNote(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await financeService.createVendorNote(req.valid.body as VendorNoteBody, authUser(req)));
}

export const cancelVendorNote = cancelOf('vendorNote');

export async function vendorOutstanding(_req: Request, res: Response) {
  res.json(await financeService.vendorOutstanding());
}

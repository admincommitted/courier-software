import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import type { LedgerQuery, ReasonBody } from '../accounts.validation';
import { purchaseService } from './purchase.service';
import type { BillBody, BillListQuery, PaymentBody, PaymentListQuery, RecoQuery } from './purchase.validation';

// ---------- purchase bills ----------

export async function listBills(req: Request, res: Response) {
  res.json(await purchaseService.listBills(req.valid.query as BillListQuery));
}

export async function createBill(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await purchaseService.createBill(req.valid.body as BillBody, authUser(req)));
}

export async function getBill(req: Request, res: Response) {
  res.json(await purchaseService.getBill(req.params.id as string));
}

export async function reco(req: Request, res: Response) {
  res.json(await purchaseService.reco(req.params.id as string, (req.valid.query as RecoQuery).tolerance));
}

export async function cancelBill(req: Request, res: Response) {
  const { reason } = req.valid.body as ReasonBody;
  res.status(HttpStatus.CREATED).json(await purchaseService.cancelBill(req.params.id as string, reason, authUser(req)));
}

// ---------- vendor payments ----------

export async function listPayments(req: Request, res: Response) {
  res.json(await purchaseService.listPayments(req.valid.query as PaymentListQuery));
}

export async function createPayment(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await purchaseService.createPayment(req.valid.body as PaymentBody, authUser(req)));
}

export async function cancelPayment(req: Request, res: Response) {
  const { reason } = req.valid.body as ReasonBody;
  res.status(HttpStatus.CREATED).json(await purchaseService.cancelPayment(req.params.id as string, reason, authUser(req)));
}

// ---------- vendor ledger ----------

export async function vendorLedger(req: Request, res: Response) {
  res.json(await purchaseService.ledger(req.params.id as string, req.valid.query as LedgerQuery));
}

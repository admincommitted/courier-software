import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { walletService } from './wallet.service';
import type { AdjustBody, RechargeBody, StatementQuery, WalletListQuery, WalletSettingsBody } from './wallet.validation';

// ---------- staff ----------

export async function list(req: Request, res: Response) {
  res.json(await walletService.list(req.valid.query as WalletListQuery));
}

export async function statement(req: Request, res: Response) {
  res.json(await walletService.statement(req.params.customerId as string, req.valid.query as StatementQuery));
}

export async function statementCsv(req: Request, res: Response) {
  const csv = walletService.statementCsv(await walletService.statement(req.params.customerId as string, req.valid.query as StatementQuery));
  sendCsv(res, csv.name, csv.rows);
}

export async function settings(req: Request, res: Response) {
  res.json(await walletService.settings(req.params.customerId as string, req.valid.body as WalletSettingsBody, authUser(req)));
}

export async function recharge(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await walletService.recharge(req.params.customerId as string, req.valid.body as RechargeBody, authUser(req)));
}

export async function adjust(req: Request, res: Response) {
  const txn = await walletService.adjust(req.params.customerId as string, req.valid.body as AdjustBody, authUser(req));
  // nothing moved (amount rounds to 0): empty answer, as before
  if (txn === null) res.status(HttpStatus.CREATED).end();
  else res.status(HttpStatus.CREATED).json(txn);
}

// ---------- portal: the customer's own wallet (behind requirePortalUser) ----------

export async function portalStatement(req: Request, res: Response) {
  res.json(await walletService.statement(authUser(req).customerId!, req.valid.query as StatementQuery));
}

export async function portalStatementCsv(req: Request, res: Response) {
  const csv = walletService.statementCsv(await walletService.statement(authUser(req).customerId!, req.valid.query as StatementQuery));
  sendCsv(res, csv.name, csv.rows);
}

import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { fieldCashService, todayIst } from './cash.service';
import type { CashEntryBody, CashReportQuery, DayQuery, HandoverBody, ReceiveBody } from './cash.validation';

// Field staff: always their own entries, so no extra permission.

export async function addEntry(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await fieldCashService.addEntry(authUser(req), req.valid.body as CashEntryBody));
}

export async function removeEntry(req: Request, res: Response) {
  res.json(await fieldCashService.removeEntry(authUser(req), req.params.id as string));
}

export async function myDay(req: Request, res: Response) {
  const { date } = req.valid.query as DayQuery;
  res.json(await fieldCashService.day(authUser(req).id, date ?? todayIst()));
}

export async function handover(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await fieldCashService.handover(authUser(req), req.valid.body as HandoverBody));
}

// Office side.

export async function report(req: Request, res: Response) {
  res.json(await fieldCashService.report(req.valid.query as CashReportQuery));
}

export async function staffDay(req: Request, res: Response) {
  const { date } = req.valid.query as DayQuery;
  res.json(await fieldCashService.day(req.params.userId as string, date ?? todayIst()));
}

export async function reportCsv(req: Request, res: Response) {
  const q = req.valid.query as CashReportQuery;
  sendCsv(res, `field-cash-${q.date ?? todayIst()}.csv`, await fieldCashService.csvRows(q));
}

export async function receive(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await fieldCashService.receive(authUser(req), req.params.id as string, req.valid.body as ReceiveBody));
}

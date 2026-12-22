import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { onlinePaymentsService } from './online-payments.service';
import type { OnlinePaymentListQuery, TopupFailBody, TopupStartBody, TopupVerifyBody } from './online-payments.validation';

// ---------- portal: the customer's own top-ups (behind requirePortalUser) ----------

export async function topupInfo(req: Request, res: Response) {
  res.json(await onlinePaymentsService.info(authUser(req).customerId!));
}

export async function topupHistory(req: Request, res: Response) {
  res.json(await onlinePaymentsService.list({}, authUser(req).customerId!));
}

export async function topupStart(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await onlinePaymentsService.start(authUser(req), (req.valid.body as TopupStartBody).amount));
}

export async function topupVerify(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await onlinePaymentsService.verify(authUser(req), req.valid.body as TopupVerifyBody));
}

export async function topupFailed(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await onlinePaymentsService.fail(authUser(req), req.valid.body as TopupFailBody));
}

export async function topupTestPay(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await onlinePaymentsService.testPay(authUser(req), req.params.orderId as string));
}

// ---------- staff ----------

export async function list(req: Request, res: Response) {
  res.json(await onlinePaymentsService.list(req.valid.query as OnlinePaymentListQuery));
}

export async function status(_req: Request, res: Response) {
  res.json(onlinePaymentsService.status());
}

// ---------- Razorpay webhook (no login; signed raw body) ----------

export async function razorpayWebhook(req: Request, res: Response) {
  const sig = req.headers['x-razorpay-signature'];
  res.status(HttpStatus.OK).json(await onlinePaymentsService.webhook(req.rawBody, typeof sig === 'string' ? sig : undefined));
}

import type { Request, Response } from 'express';
import { BadRequestError, sendCsv } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { D, money } from '../../utils/money';
import { costOf } from '../accounts/vendor-cost/vendor-cost.service';
import { istDay } from './aggregate';
import { REGISTER_CSV_MAX, REGISTER_PREVIEW, reportsService } from './reports.service';
import type { MisQuery, PendingQuery, RegisterQuery, SalesQuery } from './reports.validation';

const day = (d: Date | null | undefined) => (d ? istDay(d) : '');

export async function mis(req: Request, res: Response) {
  res.json(await reportsService.mis(req.valid.query as MisQuery, authUser(req)));
}

export async function misCsv(req: Request, res: Response) {
  const q = req.valid.query as MisQuery;
  const r = await reportsService.mis(q, authUser(req));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cols = (x: any) => [x.label, x.awbs, x.pieces, x.actualWeight, x.chargeableWeight, x.sale, ...(r.showCost ? [x.purchase, x.profit, x.marginPct, x.noCost] : [])];
  const header = [q.groupBy, 'AWBs', 'Pieces', 'Actual kg', 'Chargeable kg', 'Sale (excl. GST)', ...(r.showCost ? ['Purchase', 'Profit', 'Margin %', 'AWBs without cost'] : [])];
  sendCsv(res, `mis-${q.groupBy}-${q.from}-to-${q.to}.csv`, [header, ...r.rows.map(cols), cols(r.total)]);
}

export async function register(req: Request, res: Response) {
  res.json(await reportsService.awbRegister(req.valid.query as RegisterQuery, authUser(req), REGISTER_PREVIEW));
}

export async function registerCsv(req: Request, res: Response) {
  const q = req.valid.query as RegisterQuery;
  const r = await reportsService.awbRegister(q, authUser(req), REGISTER_CSV_MAX);
  if (r.truncated) throw new BadRequestError(`More than ${REGISTER_CSV_MAX} AWBs: pick a shorter period.`);
  const cost = r.showCost;
  const header = ['Date', 'AWB', 'Customer code', 'Customer', 'Service', ...(cost ? ['Vendor'] : []), 'Hub', 'Reference', 'Consignee', 'City', 'Country', 'Pieces', 'Actual kg', 'Chargeable kg',
    'Freight', 'Fuel', 'Other', 'Sale (excl. GST)', ...(cost ? ['Purchase', 'Profit'] : []), 'Payment', 'Status', 'Forwarding no.', 'Delivered', 'Invoice'];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = r.rows.map((s: any) => [
    day(s.bookingDate), s.awbNo, s.customer.code, s.customer.name, s.service.code, ...(cost ? [s.service.vendor?.code ?? ''] : []), s.hub?.code ?? '', s.referenceNo ?? '', s.consigneeName,
    s.destCity ?? '', s.destCountry, s.pieces, s.actualWeight, s.chargeableWeight, s.freight, s.fuelSurcharge, s.otherCharges, s.taxableAmount,
    ...(cost ? ((c) => [c ?? '', c === null ? '' : money(D(s.taxableAmount).sub(c))])(costOf(s)) : []),
    s.paymentMode, s.status, s.forwardingNo ?? '', day(s.deliveredAt), s.invoice?.invoiceNo ?? '',
  ]);
  sendCsv(res, `awb-register-${q.from}-to-${q.to}.csv`, [header, ...rows]);
}

export async function sales(req: Request, res: Response) {
  res.json(await reportsService.sales(req.valid.query as SalesQuery));
}

export async function salesCsv(req: Request, res: Response) {
  const q = req.valid.query as SalesQuery;
  const r = await reportsService.sales(q);
  const sign = (kind: string) => (kind === 'CREDIT' ? -1 : 1);
  sendCsv(res, `sales-register-${q.from}-to-${q.to}.csv`, [
    ['Date', 'Type', 'Number', 'Against invoice', 'Customer code', 'Customer', 'GSTIN', 'State', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
    ...r.invoices.map((i) => [day(i.invoiceDate), 'INVOICE', i.invoiceNo, '', i.customer.code, i.customer.name, i.customer.gstin ?? '', i.customer.state ?? '', i.taxableAmount, i.cgst, i.sgst, i.igst, i.total]),
    ...r.notes.map((n) => {
      const s = sign(n.kind);
      return [day(n.noteDate), n.kind === 'CREDIT' ? 'CREDIT NOTE' : 'DEBIT NOTE', n.noteNo, n.invoice?.invoiceNo ?? '', n.customer.code, n.customer.name, n.customer.gstin ?? '', n.customer.state ?? '',
        D(n.taxableAmount).mul(s), D(n.cgst).mul(s), D(n.sgst).mul(s), D(n.igst).mul(s), D(n.total).mul(s)];
    }),
    ['', 'NET', '', '', '', '', '', '', r.totals.net.taxableAmount, r.totals.net.cgst, r.totals.net.sgst, r.totals.net.igst, r.totals.net.total],
  ]);
}

export async function pending(req: Request, res: Response) {
  res.json(await reportsService.pending(req.valid.query as PendingQuery, authUser(req)));
}

export async function pendingCsv(req: Request, res: Response) {
  const r = await reportsService.pending(req.valid.query as PendingQuery, authUser(req));
  sendCsv(res, `pending-awbs-${istDay(r.asOf)}.csv`, [
    ['Booked', 'Age (days)', 'AWB', 'Customer', 'Service', 'Hub', 'Destination', 'Pieces', 'Chargeable kg', 'Status', 'Last update', 'Last update at', 'Forwarding no.'],
    ...r.rows.map((s) => [day(s.bookingDate), s.ageDays, s.awbNo, `${s.customer.code} ${s.customer.name}`, s.service.code, s.hub?.code ?? '', [s.destCity, s.destCountry].filter(Boolean).join(', '),
      s.pieces, s.chargeableWeight, s.status, s.lastEvent?.description ?? '', s.lastEvent ? s.lastEvent.eventAt.toISOString() : '', s.forwardingNo ?? '']),
  ]);
}

export async function outstanding(_req: Request, res: Response) {
  res.json(await reportsService.outstanding());
}

export async function outstandingCsv(_req: Request, res: Response) {
  const r = await reportsService.outstanding();
  sendCsv(res, `outstanding-${istDay(r.asOf)}.csv`, [
    ['Customer code', 'Customer', 'Credit limit', 'Balance', 'Open invoices', 'On account', '0-30', '31-60', '61-90', '90+', 'Unbilled', 'Exposure', 'Over limit'],
    ...r.rows.map((x) => [x.customer.code, x.customer.name, x.customer.creditLimit, x.balance, x.invoicesOpen, x.onAccount, x.ageing['0-30'], x.ageing['31-60'], x.ageing['61-90'], x.ageing['90+'], x.unbilled, x.exposure, x.overLimit ? 'YES' : '']),
    ['', 'TOTAL', '', r.totals.balance, '', '', '', '', '', '', r.totals.unbilled, r.totals.exposure, ''],
  ]);
}

import type { Request, Response } from 'express';
import { HttpStatus, sendCsv, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { awbLabelHtml } from './awb-label';
import { commercialInvoiceHtml } from './commercial-invoice';
import type { ListShipmentsQuery } from './shipments.filters';
import type { CreateShipmentInput, SalesBillingInput, UpdateShipmentInput } from './shipments.schemas';
import { shipmentsService } from './shipments.service';
import type { AwbLabelsQuery, BookingLayoutBody, ForwardingNoBody, ImportBody, InScanBody, ReasonBody, UnholdBody } from './shipments.validation';

const id = (req: Request) => req.params.id as string;

/** Printable HTML page (labels, invoice): no outside content, inline styles (and scripts for labels) only. */
function sendHtml(res: Response, html: string, csp: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', csp);
  res.send(html);
}
const LABEL_CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:";
const INVOICE_CSP = "default-src 'none'; style-src 'unsafe-inline'";

export async function list(req: Request, res: Response) {
  res.json(await shipmentsService.list(req.valid.query as ListShipmentsQuery, authUser(req)));
}

export async function exportCsv(req: Request, res: Response) {
  sendCsv(res, 'awbs.csv', await shipmentsService.exportRows(req.valid.query as ListShipmentsQuery, authUser(req)));
}

export function importTemplate(_req: Request, res: Response) {
  sendCsv(res, 'awb-import-template.csv', shipmentsService.importTemplateRows());
}

export async function importCsv(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.importCsv(req.valid.body as ImportBody, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.create(req.valid.body as CreateShipmentInput, authUser(req)));
}

export async function bookingFields(_req: Request, res: Response) {
  res.json(await shipmentsService.bookingFields());
}

export async function bookingLayout(req: Request, res: Response) {
  res.json(await shipmentsService.setBookingLayout(req.valid.body as BookingLayoutBody, authUser(req)));
}

export async function awbLabels(req: Request, res: Response) {
  const list = await shipmentsService.awbLabels((req.valid.query as AwbLabelsQuery).ids, authUser(req));
  sendHtml(res, awbLabelHtml(list), LABEL_CSP);
}

export async function awbLabel(req: Request, res: Response) {
  const s = await shipmentsService.awbLabel(id(req), authUser(req));
  sendHtml(res, awbLabelHtml([s]), LABEL_CSP);
}

export async function get(req: Request, res: Response) {
  res.json(await shipmentsService.get(id(req), authUser(req)));
}

export async function update(req: Request, res: Response) {
  res.json(await shipmentsService.update(id(req), req.valid.body as UpdateShipmentInput, authUser(req)));
}

/** Hub in-scan by AWB number, optionally with the scale weight. */
export async function inScan(req: Request, res: Response) {
  const b = req.valid.body as InScanBody;
  res.status(HttpStatus.CREATED).json(await shipmentsService.inScan(b.awbNo, b.weight, authUser(req)));
}

export async function carrierBook(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.bookWithCarrier(id(req), authUser(req)));
}

export async function forwardingNo(req: Request, res: Response) {
  res.json(await shipmentsService.setForwardingNo(id(req), (req.valid.body as ForwardingNoBody).forwardingNo, authUser(req)));
}

/** The carrier's label (PDF, PNG or ZPL text). */
export async function carrierLabel(req: Request, res: Response) {
  const l = await shipmentsService.carrierLabel(id(req), authUser(req));
  const mime = l.format === 'PNG' ? 'image/png' : l.format === 'ZPL' ? 'text/plain' : 'application/pdf';
  sendFile(res, l.data, { mime, name: `${l.awbNo}.${l.format.toLowerCase()}` });
}

/** Commercial / proforma invoice for export paperwork (HTML, print to PDF). */
export async function commercialInvoice(req: Request, res: Response) {
  const { shipment, customer } = await shipmentsService.commercialInvoice(id(req), authUser(req));
  sendHtml(res, commercialInvoiceHtml(shipment, customer), INVOICE_CSP);
}

export async function hold(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.hold(id(req), true, (req.valid.body as ReasonBody).reason, authUser(req)));
}

export async function unhold(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.hold(id(req), false, (req.valid.body as UnholdBody).reason ?? '', authUser(req)));
}

/** Who did what to this AWB: edits, holds, scans and status changes, newest first. */
export async function history(req: Request, res: Response) {
  res.json(await shipmentsService.history(id(req), authUser(req)));
}

/** Sales billing tab: manual freight, FSC, charges, discount or reverse total. */
export async function salesBilling(req: Request, res: Response) {
  res.json(await shipmentsService.setSalesBilling(id(req), req.valid.body as SalesBillingInput, authUser(req)));
}

/** Back to the contract price. */
export async function resetSalesBilling(req: Request, res: Response) {
  res.json(await shipmentsService.setSalesBilling(id(req), null, authUser(req)));
}

export async function cancel(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.cancel(id(req), (req.valid.body as ReasonBody).reason, authUser(req)));
}

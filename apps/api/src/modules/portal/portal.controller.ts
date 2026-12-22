import type { Request, Response } from 'express';
import { HttpStatus, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { portalService } from './portal.service';
import type { BookBody, LedgerQuery, PickupBody, PortalShipmentListQuery, QuoteBody, TicketBody, TicketCommentBody } from './portal.validation';

export async function me(req: Request, res: Response) {
  res.json(await portalService.me(authUser(req)));
}

// ----- shipments -----

export async function services(req: Request, res: Response) {
  res.json(await portalService.services(authUser(req)));
}

export async function quote(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.quote(authUser(req), req.valid.body as QuoteBody));
}

export async function listShipments(req: Request, res: Response) {
  res.json(await portalService.list(authUser(req), req.valid.query as PortalShipmentListQuery));
}

export async function book(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.book(authUser(req), req.valid.body as BookBody));
}

export async function getShipment(req: Request, res: Response) {
  res.json(await portalService.shipment(authUser(req), req.params.awb as string));
}

export async function label(req: Request, res: Response) {
  const l = await portalService.label(authUser(req), req.params.awb as string);
  sendFile(res, l.data, { mime: l.mime, name: l.name });
}

export async function cancelShipment(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.cancel(authUser(req), req.params.awb as string));
}

// ----- pickups -----

export async function listPickups(req: Request, res: Response) {
  res.json(await portalService.pickupList(authUser(req)));
}

export async function createPickup(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.pickup(authUser(req), req.valid.body as PickupBody));
}

// ----- billing -----

export async function listInvoices(req: Request, res: Response) {
  res.json(await portalService.invoiceList(authUser(req)));
}

export async function printInvoice(req: Request, res: Response) {
  const html = await portalService.invoicePrint(authUser(req), req.params.id as string);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
}

export async function ledger(req: Request, res: Response) {
  res.json(await portalService.ledger(authUser(req), req.valid.query as LedgerQuery));
}

// ----- complaints -----

export async function listTickets(req: Request, res: Response) {
  res.json(await portalService.ticketList(authUser(req)));
}

export async function createTicket(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.createTicket(authUser(req), req.valid.body as TicketBody));
}

export async function getTicket(req: Request, res: Response) {
  res.json(await portalService.ticketGet(authUser(req), req.params.id as string));
}

export async function commentTicket(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await portalService.ticketComment(authUser(req), req.params.id as string, (req.valid.body as TicketCommentBody).body));
}

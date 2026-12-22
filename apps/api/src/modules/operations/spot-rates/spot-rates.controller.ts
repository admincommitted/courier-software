import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { spotRateService } from './spot-rates.service';
import type { ListSpotRatesQuery, PortalSpotRateBody, QuoteBody, SpotRateBody } from './spot-rates.validation';

const id = (req: Request) => req.params.id as string;

// ---- staff

export async function list(req: Request, res: Response) {
  res.json(await spotRateService.list(req.valid.query as ListSpotRatesQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await spotRateService.create(req.valid.body as SpotRateBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(spotRateService.view(await spotRateService.get(id(req)), authUser(req)));
}

export async function quote(req: Request, res: Response) {
  const u = authUser(req);
  res.status(HttpStatus.CREATED).json(spotRateService.view(await spotRateService.quote(id(req), req.valid.body as QuoteBody, u), u));
}

/** Staff can accept on the customer's behalf (phone / mail approval); the portal uses the same handlers. */
export async function accept(req: Request, res: Response) {
  const u = authUser(req);
  res.status(HttpStatus.CREATED).json(spotRateService.view(await spotRateService.decide(id(req), true, u), u));
}

export async function reject(req: Request, res: Response) {
  const u = authUser(req);
  res.status(HttpStatus.CREATED).json(spotRateService.view(await spotRateService.decide(id(req), false, u), u));
}

export async function cancel(req: Request, res: Response) {
  const u = authUser(req);
  res.status(HttpStatus.CREATED).json(spotRateService.view(await spotRateService.cancel(id(req), u), u));
}

// ---- customer portal

export async function portalList(req: Request, res: Response) {
  res.json(await spotRateService.list({}, authUser(req)));
}

export async function portalCreate(req: Request, res: Response) {
  const u = authUser(req);
  await spotRateService.assertPortalOpen(u.customerId!);
  const b = req.valid.body as PortalSpotRateBody;
  res.status(HttpStatus.CREATED).json(spotRateService.view(await spotRateService.create({ ...b, customerId: u.customerId! }, u), u));
}

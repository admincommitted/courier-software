import type { Request, Response } from 'express';
import { authUser } from '../../../middlewares/auth.middleware';
import type { CustomerMainBody, ServiceSettings, VendorSettings } from '../party-settings';
import { partySettingsService } from './party-settings.service';

const id = (req: Request) => req.params.id as string;

// ---------------------------------------------------------------- customer form

export async function customerForm(req: Request, res: Response) {
  res.json(await partySettingsService.customerForm(id(req)));
}

export async function saveCustomerMain(req: Request, res: Response) {
  res.json(await partySettingsService.saveCustomerMain(id(req), req.valid.body as CustomerMainBody, authUser(req)));
}

/** One tab of the form; the body is checked against that tab's schema inside. */
export async function saveCustomerSection(req: Request, res: Response) {
  res.json(await partySettingsService.saveCustomerSection(id(req), req.params.section as string, req.body ?? {}, authUser(req)));
}

export function switchCatalog(_req: Request, res: Response) {
  res.json(partySettingsService.switchCatalog());
}

// ---------------------------------------------------------------- service

export async function serviceSettings(req: Request, res: Response) {
  res.json(await partySettingsService.serviceSettings(id(req)));
}

export async function saveServiceSettings(req: Request, res: Response) {
  res.json(await partySettingsService.saveServiceSettings(id(req), req.valid.body as ServiceSettings, req.body, authUser(req)));
}

export async function saveServiceSwitches(req: Request, res: Response) {
  res.json(await partySettingsService.saveServiceSwitches(id(req), req.body, authUser(req)));
}

// ---------------------------------------------------------------- vendor

export async function vendorSettings(req: Request, res: Response) {
  res.json(await partySettingsService.vendorSettings(id(req)));
}

export async function saveVendorSettings(req: Request, res: Response) {
  res.json(await partySettingsService.saveVendorSettings(id(req), req.valid.body as VendorSettings, req.body, authUser(req)));
}

export async function saveVendorSwitches(req: Request, res: Response) {
  res.json(await partySettingsService.saveVendorSwitches(id(req), req.body, authUser(req)));
}

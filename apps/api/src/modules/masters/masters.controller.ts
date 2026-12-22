import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { mastersService } from './masters.service';
import type {
  CompanyBody, CustomerBody, CustomerListQuery, FuelBody, HubBody, SeriesBody, ServiceBody, UpdateCompanyBody, UpdateCustomerBody, UpdateHubBody,
  UpdateSeriesBody, UpdateServiceBody, UpdateVendorBody, UpdateZoneBody, VendorBody, ZoneBody,
} from './masters.validation';

const id = (req: Request) => req.params.id as string;

// ---------------------------------------------------------------- companies

export async function listCompanies(_req: Request, res: Response) {
  res.json(await mastersService.listCompanies());
}

export async function createCompany(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createCompany(req.valid.body as CompanyBody, authUser(req)));
}

export async function updateCompany(req: Request, res: Response) {
  res.json(await mastersService.updateCompany(id(req), req.valid.body as UpdateCompanyBody, authUser(req)));
}

export async function addSeries(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.addSeries(id(req), req.valid.body as SeriesBody, authUser(req)));
}

export async function updateSeries(req: Request, res: Response) {
  res.json(await mastersService.updateSeries(id(req), req.params.sid as string, req.valid.body as UpdateSeriesBody, authUser(req)));
}

// ---------------------------------------------------------------- hubs

export async function listHubs(_req: Request, res: Response) {
  res.json(await mastersService.listHubs());
}

export async function createHub(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createHub(req.valid.body as HubBody, authUser(req)));
}

export async function updateHub(req: Request, res: Response) {
  res.json(await mastersService.updateHub(id(req), req.valid.body as UpdateHubBody, authUser(req)));
}

// ---------------------------------------------------------------- customers

export async function listCustomers(req: Request, res: Response) {
  res.json(await mastersService.listCustomers(req.valid.query as CustomerListQuery));
}

export async function getCustomer(req: Request, res: Response) {
  res.json(await mastersService.getCustomer(id(req)));
}

export async function createCustomer(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createCustomer(req.valid.body as CustomerBody, authUser(req)));
}

export async function updateCustomer(req: Request, res: Response) {
  res.json(await mastersService.updateCustomer(id(req), req.valid.body as UpdateCustomerBody, authUser(req)));
}

// ---------------------------------------------------------------- vendors

export async function listVendors(_req: Request, res: Response) {
  res.json(await mastersService.listVendors());
}

export async function createVendor(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createVendor(req.valid.body as VendorBody, authUser(req)));
}

export async function updateVendor(req: Request, res: Response) {
  res.json(await mastersService.updateVendor(id(req), req.valid.body as UpdateVendorBody, authUser(req)));
}

export async function vendorFuel(req: Request, res: Response) {
  res.json(await mastersService.fuel(id(req)));
}

export async function addFuel(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.addFuel(req.valid.body as FuelBody));
}

// ---------------------------------------------------------------- services

export async function listServices(_req: Request, res: Response) {
  res.json(await mastersService.listServices());
}

export async function createService(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createService(req.valid.body as ServiceBody, authUser(req)));
}

export async function updateService(req: Request, res: Response) {
  res.json(await mastersService.updateService(id(req), req.valid.body as UpdateServiceBody, authUser(req)));
}

// ---------------------------------------------------------------- zones

export async function listZones(_req: Request, res: Response) {
  res.json(await mastersService.listZones());
}

export async function createZone(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await mastersService.createZone(req.valid.body as ZoneBody, authUser(req)));
}

export async function updateZone(req: Request, res: Response) {
  res.json(await mastersService.updateZone(id(req), req.valid.body as UpdateZoneBody, authUser(req)));
}

export async function removeZone(req: Request, res: Response) {
  res.json(await mastersService.removeZone(id(req), authUser(req)));
}

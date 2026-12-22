import { z } from 'zod';
import { PageQuery } from '../../utils/pagination';
import { patchOf } from '../../utils/zod';
import { fmt, fmtRequired } from '../../utils/validators';

const code = z.string().trim().min(1).max(40).transform((s) => s.toUpperCase());
const opt = z.string().trim().max(500).optional().nullable();
const country = fmtRequired('country');
const email = z.string().trim().email('Email is not valid').optional().nullable().or(z.literal('').transform(() => null));
const awbRange = z.string().regex(/^\d+-\d+$/, 'Use from-to, e.g. 1000-1999').optional().nullable().or(z.literal('').transform(() => null));

export const listQuery = PageQuery.extend({ q: z.string().optional(), active: z.enum(['true', 'false']).optional() });
export const customerListQuery = listQuery.extend({
  customerType: z.string().optional(), salesmanId: z.string().optional(), parentCustomerId: z.string().optional(), originHubId: z.string().optional(), accountCode: z.string().optional(),
});
export type CustomerListQuery = z.infer<typeof customerListQuery>;

export const companyBody = z.object({
  code, name: z.string().min(1), gstin: fmt('gstin'), pan: fmt('pan'), address: opt, state: z.string().min(1), stateCode: fmt('stateCode'),
  bankName: opt, bankAccNo: z.string().trim().regex(/^[0-9A-Z]{6,20}$/i, 'Bank account no. must be 6 to 20 letters/digits').optional().nullable().or(z.literal('').transform(() => null)), bankIfsc: fmt('ifsc'), email, phone: fmt('phone'), website: opt,
  city: opt, pincode: fmt('pincodeIN'), cin: fmt('cin'), sacCode: z.string().trim().regex(/^\d{4,8}$/, 'SAC code must be 4 to 8 digits').optional().nullable().or(z.literal('').transform(() => null)), active: z.boolean().optional(),
});
export type CompanyBody = z.infer<typeof companyBody>;
export const updateCompanyBody = patchOf(companyBody);
export type UpdateCompanyBody = z.infer<typeof updateCompanyBody>;

export const seriesBody = z.object({
  prefix: z.string().min(1).max(40), suffix: z.string().max(20).optional(), name: opt, code: opt, invoiceHead: opt,
  nextNo: z.number().int().min(1).optional(), width: z.number().int().min(1).max(10).optional(), active: z.boolean().optional(),
});
export type SeriesBody = z.infer<typeof seriesBody>;
export const updateSeriesBody = patchOf(seriesBody);
export type UpdateSeriesBody = z.infer<typeof updateSeriesBody>;

export const hubBody = z.object({
  code, name: z.string().min(1), city: opt, country: country.optional(), active: z.boolean().optional(),
  type: z.enum(['ORIGIN', 'TRANSIT', 'DESTINATION', 'BRANCH', 'FRANCHISE']).optional().nullable(), contractHead: opt, phone: fmt('phone'),
  email, address: opt, state: opt, stateCode: fmt('stateCode'), airportCode: opt, airportName: opt,
  trackingName: opt, isDestination: z.boolean().optional(), companyId: z.string().optional().nullable(),
  cashAwbRange: awbRange,
  otherAwbRange: awbRange,
});
export type HubBody = z.infer<typeof hubBody>;
export const updateHubBody = patchOf(hubBody);
export type UpdateHubBody = z.infer<typeof updateHubBody>;

export const customerBody = z.object({
  code, name: z.string().min(1), contactPerson: opt, email, phone: fmt('phone'),
  address: opt, city: opt, state: opt, pincode: opt, country: country.optional(), gstin: fmt('gstin'), pan: fmt('pan'), iec: fmt('iec'),
  adCode: z.string().trim().regex(/^\d{7,14}$/, 'AD code must be 7 to 14 digits').optional().nullable().or(z.literal('').transform(() => null)), lutNo: opt,
  lutValidTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform((v) => (v ? new Date(`${v}T00:00:00Z`) : v)),
  creditLimit: z.coerce.number().min(0).optional(), settings: z.record(z.string(), z.unknown()).optional(),
  billingCompanyId: z.string().optional().nullable(), active: z.boolean().optional(),
});
export type CustomerBody = z.infer<typeof customerBody>;
export const updateCustomerBody = patchOf(customerBody);
export type UpdateCustomerBody = z.infer<typeof updateCustomerBody>;

export const vendorBody = z.object({ code, name: z.string().min(1), carrierCode: z.string().min(1).optional(), active: z.boolean().optional() });
export type VendorBody = z.infer<typeof vendorBody>;
export const updateVendorBody = patchOf(vendorBody);
export type UpdateVendorBody = z.infer<typeof updateVendorBody>;

export const fuelBody = z.object({ vendorId: z.string(), percent: z.coerce.number().min(0).max(100), effectiveFrom: z.coerce.date() });
export type FuelBody = z.infer<typeof fuelBody>;

export const serviceBody = z.object({
  code, name: z.string().min(1), vendorId: z.string(), carrierServiceCode: opt,
  credentialProfile: z.string().regex(/^[A-Za-z0-9_]+$/).optional().nullable(),
  mode: z.enum(['AIR', 'SURFACE', 'OCEAN']).optional(), volumetricDivisor: z.coerce.number().int().positive().optional(),
  weightRounding: z.coerce.number().min(0).optional(), minWeightPerPiece: z.coerce.number().optional().nullable(),
  maxWeightPerPiece: z.coerce.number().optional().nullable(), maxPieces: z.coerce.number().int().optional().nullable(),
  autoBook: z.boolean().optional(), active: z.boolean().optional(),
});
export type ServiceBody = z.infer<typeof serviceBody>;
export const updateServiceBody = patchOf(serviceBody);
export type UpdateServiceBody = z.infer<typeof updateServiceBody>;

export const zoneBody = z.object({ code, name: z.string().min(1), countries: z.array(country).default([]) });
export type ZoneBody = z.infer<typeof zoneBody>;
export const updateZoneBody = patchOf(zoneBody);
export type UpdateZoneBody = z.infer<typeof updateZoneBody>;


/** CSV import body (address-book pincodes and simple masters). */
export const csvBody = z.object({ csv: z.string().min(1).max(10_000_000) });
export type CsvBody = z.infer<typeof csvBody>;

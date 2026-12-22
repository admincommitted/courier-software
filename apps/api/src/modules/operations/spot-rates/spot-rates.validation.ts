import { z } from 'zod';
import { amt, optStr, ymd } from '../operations.validation';

const dimension = z.object({ length: z.coerce.number().positive().max(1000), breadth: z.coerce.number().positive().max(1000), height: z.coerce.number().positive().max(1000), count: z.coerce.number().int().min(1).max(999).default(1) });

export const spotRateBody = z.object({
  customerId: z.string().min(1),
  serviceId: z.string().optional(),
  destCountry: z.string().trim().length(2).transform((v) => v.toUpperCase()),
  destPincode: optStr(12),
  destCity: optStr(80),
  destState: optStr(80),
  docType: z.enum(['DOX', 'NDOX']).default('NDOX'),
  pieces: z.coerce.number().int().min(1).max(999),
  actualWeight: z.coerce.number().positive().max(100_000),
  dimensions: z.array(dimension).max(50).default([]),
  requiredTotal: amt.optional(),
  remarks: optStr(500),
});
export type SpotRateBody = z.infer<typeof spotRateBody>;

export const portalSpotRateBody = spotRateBody.omit({ customerId: true });
export type PortalSpotRateBody = z.infer<typeof portalSpotRateBody>;

export const quoteBody = z.object({
  freightPerKg: amt,
  fscPercent: z.coerce.number().min(0).max(100).default(0),
  gstPercent: z.coerce.number().min(0).max(28).default(18),
  otherCharges: amt.default(0),
  purchaseTotal: amt.optional(),
  validTill: ymd.optional(),
  quoteNote: optStr(500),
});
export type QuoteBody = z.infer<typeof quoteBody>;

export const listSpotRatesQuery = z.object({ status: z.string().optional(), customerId: z.string().optional(), requestNo: z.string().optional(), from: ymd.optional(), to: ymd.optional() });
export type ListSpotRatesQuery = z.infer<typeof listSpotRatesQuery>;

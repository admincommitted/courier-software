import { z } from 'zod';

export const BoxSchema = z.object({
  length: z.coerce.number().min(0),
  breadth: z.coerce.number().min(0),
  height: z.coerce.number().min(0),
  weight: z.coerce.number().min(0),
  count: z.coerce.number().int().min(1).max(999).optional(),
});

/** Weights typed by hand on the AWB (awb.weight:manual). */
export const WeightOverrideSchema = z.object({
  actualWeight: z.coerce.number().min(0).optional(),
  volumetricWeight: z.coerce.number().min(0).optional(),
  chargeableWeight: z.coerce.number().positive().optional(),
});
export type WeightOverride = z.infer<typeof WeightOverrideSchema>;

export const quoteBody = z.object({
  customerId: z.string(),
  serviceId: z.string().optional(), // omit to quote every service that has a rate
  destCountry: z.string().length(2).transform((s) => s.toUpperCase()),
  docType: z.enum(['DOX', 'NDOX']).default('NDOX'),
  actualWeight: z.coerce.number().min(0).optional(),
  boxes: z.array(BoxSchema).default([]),
  consignerWeight: z.coerce.number().min(0).optional(),
  addWeight: z.coerce.number().min(0).optional(),
  date: z.coerce.date().optional(),
  originCountry: z.string().length(2).transform((s) => s.toUpperCase()).optional(),
});
export type QuoteBody = z.infer<typeof quoteBody>;

export const vendorCompareBody = quoteBody
  .omit({ customerId: true, serviceId: true })
  .extend({ serviceId: z.string().optional(), vendorId: z.string().optional() });
export type VendorCompareBody = z.infer<typeof vendorCompareBody>;

export const fscBody = z
  .object({
    side: z.enum(['SALES', 'PURCHASE']),
    customerId: z.string().nullable().optional(),
    serviceId: z.string().nullable().optional(),
    vendorId: z.string().nullable().optional(),
    percent: z.coerce.number().min(0).max(100),
    effectiveFrom: z.coerce.date(),
    effectiveTo: z.coerce.date().nullable().optional(),
    active: z.boolean().default(true),
  })
  .refine((f) => f.side === 'SALES' || !f.customerId, { message: 'A purchase FSC can not be customer-wise', path: ['customerId'] })
  .refine((f) => !f.effectiveTo || f.effectiveTo >= f.effectiveFrom, { message: 'Effective to is before effective from', path: ['effectiveTo'] });
export type FscBody = z.infer<typeof fscBody>;

export const fscListQuery = z.object({
  side: z.enum(['SALES', 'PURCHASE']).optional(),
  customerId: z.string().optional(),
  serviceId: z.string().optional(),
  vendorId: z.string().optional(),
  active: z.enum(['true', 'false']).optional(),
  on: z.coerce.date().optional(), // rules in force on this date
});
export type FscListQuery = z.infer<typeof fscListQuery>;

const slabSchema = z.object({
  fromWeight: z.coerce.number().min(0),
  toWeight: z.coerce.number().positive(),
  type: z.enum(['FLAT', 'PER_KG', 'ADDITIONAL']),
  rate: z.coerce.number().min(0),
  step: z.coerce.number().positive().optional(),
});
const chargeSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  basis: z.enum(['FIXED', 'PER_KG', 'PERCENT']).default('FIXED'),
  amount: z.coerce.number(),
  applyFsc: z.boolean().default(false),
});

export const contractBody = z
  .object({
    name: z.string().min(1),
    kind: z.enum(['CUSTOMER', 'VENDOR']),
    customerId: z.string().optional().nullable(),
    vendorId: z.string().optional().nullable(),
    serviceId: z.string(),
    destZoneId: z.string(),
    basis: z.enum(['WEIGHT', 'BOX']).default('WEIGHT'),
    docType: z.enum(['ALL', 'DOX', 'NDOX']).default('ALL'),
    currency: z.string().default('INR'),
    minFreight: z.coerce.number().min(0).default(0),
    fscPercent: z.coerce.number().min(0).max(100).optional().nullable(),
    effectiveFrom: z.coerce.date(),
    effectiveTo: z.coerce.date().optional().nullable(),
    active: z.boolean().default(true),
    productCode: z.string().trim().max(40).optional().nullable(),
    originHubId: z.string().optional().nullable(),
    originZoneId: z.string().optional().nullable(),
    originStates: z.string().trim().max(500).optional().nullable(),
    destStates: z.string().trim().max(500).optional().nullable(),
    destCities: z.string().trim().max(1000).optional().nullable(),
    destPincodes: z.string().trim().max(5000).optional().nullable(),
    destHubCode: z.string().trim().max(20).optional().nullable(),
    contractType: z.string().trim().max(30).optional().nullable(),
    weightUnit: z.enum(['KG', 'LB']).default('KG'),
    calcMethod: z.string().trim().max(30).optional().nullable(),
    tatDays: z.coerce.number().int().min(0).max(365).optional().nullable(),
    airline: z.string().trim().max(60).optional().nullable(),
    flightNo: z.string().trim().max(20).optional().nullable(),
    incoterm: z.string().trim().max(10).optional().nullable(),
    remarks: z.string().trim().max(500).optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
    slabs: z.array(slabSchema).min(1),
    charges: z.array(chargeSchema).default([]),
  })
  .superRefine((c, ctx) => {
    const sorted = [...c.slabs].sort((a, b) => a.fromWeight - b.fromWeight);
    if (sorted[0].fromWeight !== 0) ctx.addIssue({ code: 'custom', path: ['slabs'], message: 'First slab must start at 0 kg' });
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].toWeight <= sorted[i].fromWeight)
        ctx.addIssue({ code: 'custom', path: ['slabs', i], message: 'toWeight must be greater than fromWeight' });
      if (i > 0 && sorted[i].fromWeight !== sorted[i - 1].toWeight)
        ctx.addIssue({ code: 'custom', path: ['slabs', i], message: 'Slabs must be continuous (each starts where the previous ends)' });
    }
    if (c.kind === 'VENDOR' && !c.vendorId) ctx.addIssue({ code: 'custom', path: ['vendorId'], message: 'Vendor contract needs vendorId' });
  });
export type ContractBody = z.infer<typeof contractBody>;

export const contractListQuery = z.object({
  kind: z.enum(['CUSTOMER', 'VENDOR']).optional(),
  customerId: z.string().optional(),
  serviceId: z.string().optional(),
});
export type ContractListQuery = z.infer<typeof contractListQuery>;

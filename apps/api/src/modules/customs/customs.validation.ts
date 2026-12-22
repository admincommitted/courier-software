import { z } from 'zod';
import { KYC_TYPES } from './rules';

/** Company customs settings (Company.customsSettings). */
export interface CustomsSettings {
  courierName?: string;
  courierRegNo?: string;
  exportPort?: string;
  importPort?: string;
  airportName?: string;
}

const FORMS = ['CSB_III', 'CSB_IV', 'CSB_V', 'CBE_XI', 'CBE_XII', 'CBE_XIII'] as const;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const opt = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const optUpper = (max: number) => opt(max).transform((v) => (v ? v.toUpperCase() : null));

const itemInput = z.object({
  description: z.string().trim().min(1).max(200),
  hsCode: z.string().trim().max(20).nullish().transform((v) => (v ? v.replace(/\s|\./g, '') : null)),
  quantity: z.coerce.number().int().positive(),
  unit: z.string().trim().min(1).max(10).default('PCS').transform((v) => v.toUpperCase()),
  unitValue: z.coerce.number().min(0),
});

export const saveEntryBody = z.object({
  form: z.enum(FORMS),
  invoiceNo: opt(40),
  invoiceDate: ymd.nullish(),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  exchangeRate: z.coerce.number().positive().max(100000),
  invoiceValueFc: z.coerce.number().min(0),
  iec: optUpper(10),
  adCode: optUpper(20),
  gstin: optUpper(15),
  kycType: z.enum(KYC_TYPES).nullish(),
  kycNo: opt(40),
  taxStatus: z.enum(['LUT', 'IGST_PAID', 'NOT_APPLICABLE']),
  lutNo: optUpper(40),
  igstAmount: z.coerce.number().min(0).default(0),
  stateOfOrigin: opt(60),
  districtOfOrigin: opt(60),
  ecommerce: z.boolean().default(false),
  dutyAmount: z.coerce.number().min(0).default(0),
  remarks: opt(500),
  items: z.array(itemInput).max(100).optional(),
});
export type SaveEntryBody = z.infer<typeof saveEntryBody>;

export const TABS = ['pending', 'ready', 'filed', 'held', 'cleared'] as const;
export type Tab = (typeof TABS)[number];
export const listEntriesQuery = z.object({
  tab: z.enum(TABS).default('pending'),
  direction: z.enum(['EXPORT', 'IMPORT']).optional(),
  from: ymd.optional(),
  to: ymd.optional(),
  q: z.string().trim().max(40).optional(),
});
export type ListEntriesQuery = z.infer<typeof listEntriesQuery>;

export const createBatchBody = z
  .object({
    direction: z.enum(['EXPORT', 'IMPORT']),
    port: optUpper(10),
    mawbNo: opt(30),
    flightNo: optUpper(15),
    flightDate: ymd.nullish(),
    manifestId: z.string().optional(),
    awbs: z.array(z.string().trim().min(1)).max(2000).optional(),
  })
  .refine((b) => b.manifestId || b.awbs?.length, { message: 'Pick a manifest or some AWBs', path: ['awbs'] });
export type CreateBatchBody = z.infer<typeof createBatchBody>;

export const filedBody = z.object({
  refs: z.array(z.object({ awbNo: z.string().trim(), filedRef: z.string().trim().min(1).max(40) })).max(2000).default([]),
  filedRef: opt(40), // one reference for the whole batch, used where an AWB has none
});
export type FiledBody = z.infer<typeof filedBody>;

export const entryStatusBody = z
  .object({ status: z.enum(['CLEARED', 'HELD', 'FILED']), reason: opt(300), dutyAmount: z.coerce.number().min(0).optional() })
  .refine((b) => b.status !== 'HELD' || b.reason, { message: 'Say why customs is holding it', path: ['reason'] });
export type EntryStatusBody = z.infer<typeof entryStatusBody>;

export const customsSettingsBody = z.object({
  courierName: opt(120),
  courierRegNo: optUpper(40),
  exportPort: optUpper(10),
  importPort: optUpper(10),
  airportName: opt(80),
});
export type CustomsSettingsBody = z.infer<typeof customsSettingsBody>;

import { z } from 'zod';
import { paymentMode } from '../accounts.validation';

export const billLine = z.object({
  ref: z.string().trim().min(1).max(60),
  billedWeight: z.coerce.number().min(0).optional(),
  billedAmount: z.coerce.number().min(0),
});
export type BillLine = z.infer<typeof billLine>;

/** ITD purchase invoice item grid row. GST type IGST splits nothing; CGST_SGST halves the tax. */
export const billItem = z.object({
  mawb: z.string().trim().max(30).optional(),
  description: z.string().trim().min(1).max(200),
  weight: z.coerce.number().min(0).max(10_000_000).default(0),
  unitRate: z.coerce.number().min(0).max(10_000_000).default(0),
  rate: z.coerce.number().min(0).max(100_000_000).optional(), // amount; weight x unit rate when left out
  gstType: z.enum(['IGST', 'CGST_SGST', 'NONE']).default('IGST'),
  taxPercent: z.coerce.number().min(0).max(28).default(18),
});
export type BillItem = z.infer<typeof billItem>;

export const billBody = z
  .object({
    vendorId: z.string(),
    companyId: z.string(),
    billNo: z.string().trim().min(1).max(60),
    billDate: z.coerce.date(),
    periodFrom: z.coerce.date().optional(),
    periodTo: z.coerce.date().optional(),
    taxableAmount: z.coerce.number().min(0),
    gstAmount: z.coerce.number().min(0).default(0),
    notes: z.string().trim().max(500).optional(),
    dueDate: z.coerce.date().optional(),
    mawbNo: z.string().trim().max(30).optional(),
    grossWeight: z.coerce.number().min(0).max(10_000_000).optional(),
    goodsDescription: z.string().trim().max(300).optional(),
    jobNo: z.string().trim().max(40).optional(),
    subAgent: z.string().trim().max(120).optional(),
    shipperName: z.string().trim().max(120).optional(),
    flightNo: z.string().trim().max(20).optional(),
    portOfDeparture: z.string().trim().max(60).optional(),
    portOfArrival: z.string().trim().max(60).optional(),
    items: z.array(billItem).max(200).default([]),
    lines: z.array(billLine).max(20_000).default([]),
    /** Alternative to `lines`: CSV with columns awb (or ref), weight, amount. */
    linesCsv: z.string().max(5_000_000).optional(),
  })
  .refine((b) => !(b.lines.length && b.linesCsv), { message: 'Send either lines or linesCsv, not both' });
export type BillBody = z.infer<typeof billBody>;

export const paymentBody = z.object({
  vendorId: z.string(),
  companyId: z.string(),
  paymentDate: z.coerce.date(),
  amount: z.coerce.number().positive(),
  tdsAmount: z.coerce.number().min(0).default(0),
  mode: paymentMode,
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  bankAccountId: z.string().optional(),
});
export type PaymentBody = z.infer<typeof paymentBody>;

export const paymentListQuery = z.object({ vendorId: z.string().optional(), status: z.enum(['ACTIVE', 'CANCELLED']).optional() });
export type PaymentListQuery = z.infer<typeof paymentListQuery>;

export const billListQuery = paymentListQuery.extend({
  companyId: z.string().optional(),
  q: z.string().trim().max(60).optional(), // bill no.
  // AWB, forwarding no. 1 / 2, reference or parcel no. printed on a bill line
  ref: z.string().trim().max(60).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type BillListQuery = z.infer<typeof billListQuery>;

export const recoQuery = z.object({ tolerance: z.coerce.number().min(0).max(1000).default(1) });
export type RecoQuery = z.infer<typeof recoQuery>;

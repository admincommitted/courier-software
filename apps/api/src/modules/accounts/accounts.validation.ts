import { z } from 'zod';

/** Shared by receipts, refunds, vendor payments and wallet recharges. */
export const PAYMENT_MODES = ['CASH', 'CHEQUE', 'NEFT', 'UPI', 'CARD', 'OTHER'] as const;
export const paymentMode = z.enum(PAYMENT_MODES);

const amount = z.coerce.number().positive().max(1e10);
const yesNo = z.preprocess((v) => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : undefined), z.boolean().optional());

export const receiptBody = z.object({
  customerId: z.string(),
  companyId: z.string().optional(), // defaults to the customer's billing company
  receiptDate: z.coerce.date(),
  amount,
  tdsAmount: z.coerce.number().min(0).default(0),
  deductionAmount: z.coerce.number().min(0).default(0),
  roundOff: z.coerce.number().min(-100).max(100).default(0),
  gatewayType: z.string().trim().max(30).optional(),
  chequeDate: z.coerce.date().optional(),
  against: z.enum(['INVOICE', 'OPENING_BALANCE', 'DEBIT_NOTE', 'UNBILLED', 'FUTURE_INVOICES', 'FUTURE_DEBIT_NOTE']).optional(),
  mode: paymentMode,
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  bankAccountId: z.string().optional(),
  allocations: z.array(z.object({ invoiceId: z.string(), amount })).default([]),
});
export type ReceiptBody = z.infer<typeof receiptBody>;

export const noteBody = z.object({
  kind: z.enum(['CREDIT', 'DEBIT']),
  customerId: z.string(),
  invoiceId: z.string().optional(),
  noteDate: z.coerce.date(),
  taxableAmount: amount,
  reason: z.string().trim().min(3).max(500),
  category: z.string().trim().max(80).optional(),
  awbNo: z.string().trim().max(40).optional(),
});
export type NoteBody = z.infer<typeof noteBody>;

export const reasonBody = z.object({ reason: z.string().trim().min(3) });
export type ReasonBody = z.infer<typeof reasonBody>;

export const ledgerQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
export type LedgerQuery = z.infer<typeof ledgerQuery>;

export const outstandingQuery = z.object({
  to: z.coerce.date().optional(),
  companyId: z.string().optional(),
  salesmanId: z.string().optional(),
  customerType: z.string().optional(),
  hubId: z.string().optional(),
  active: yesNo,
  excludeZero: yesNo.transform((v) => v ?? true),
  excludeNegative: yesNo.transform((v) => v ?? false),
});
export type OutstandingQuery = z.infer<typeof outstandingQuery>;

export const receiptListQuery = z.object({
  customerId: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  status: z.enum(['ACTIVE', 'CANCELLED']).optional(),
});
export type ReceiptListQuery = z.infer<typeof receiptListQuery>;

export const noteListQuery = receiptListQuery.extend({ kind: z.enum(['CREDIT', 'DEBIT']).optional() });
export type NoteListQuery = z.infer<typeof noteListQuery>;

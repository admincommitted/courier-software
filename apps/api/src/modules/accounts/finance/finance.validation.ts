import { z } from 'zod';
import { patchOf } from '../../../utils/zod';
import { paymentMode } from '../accounts.validation';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').transform((v) => new Date(`${v}T00:00:00Z`));
const text = (max: number) => z.string().trim().max(max).optional();

export const rangeQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
export type RangeQuery = z.infer<typeof rangeQuery>;

export const financeListQuery = rangeQuery.extend({
  status: z.enum(['ACTIVE', 'CANCELLED']).optional(),
  customerId: z.string().optional(),
  vendorId: z.string().optional(),
  party: z.enum(['CUSTOMER', 'VENDOR']).optional(),
});
export type FinanceListQuery = z.infer<typeof financeListQuery>;

export const cancelBody = z.object({ reason: z.string().trim().min(3).max(300) });
export type CancelBody = z.infer<typeof cancelBody>;

export const bankBody = z.object({
  companyId: z.string(),
  name: z.string().trim().min(1).max(100),
  accountNo: z.string().trim().min(1).max(40),
  ifsc: text(20).nullable(),
  branch: text(100).nullable(),
  openingBalance: z.coerce.number().default(0),
  openingDate: day,
  active: z.boolean().optional(),
});
export type BankBody = z.infer<typeof bankBody>;

export const updateBankBody = patchOf(bankBody);
export type UpdateBankBody = z.infer<typeof updateBankBody>;

export const openingBody = z.object({
  party: z.enum(['CUSTOMER', 'VENDOR']),
  customerId: z.string().optional(),
  vendorId: z.string().optional(),
  companyId: z.string(),
  amount: z.coerce.number().refine((n) => n !== 0, 'Amount cannot be 0'),
  asOf: day,
  notes: text(300),
});
export type OpeningBody = z.infer<typeof openingBody>;

export const openingImportBody = z.object({ csv: z.string().min(1).max(5_000_000) });
export type OpeningImportBody = z.infer<typeof openingImportBody>;

export const transferBody = z.object({
  companyId: z.string(),
  fromAccountId: z.string(),
  toAccountId: z.string(),
  amount: z.coerce.number().positive(),
  transferDate: z.coerce.date(),
  notes: text(300),
});
export type TransferBody = z.infer<typeof transferBody>;

export const refundBody = z.object({
  customerId: z.string(),
  companyId: z.string(),
  bankAccountId: z.string().optional(),
  amount: z.coerce.number().positive(),
  refundDate: z.coerce.date(),
  mode: paymentMode,
  reference: text(100),
  notes: text(300),
});
export type RefundBody = z.infer<typeof refundBody>;

export const vendorNoteBody = z.object({
  kind: z.enum(['CREDIT', 'DEBIT']),
  vendorId: z.string(),
  companyId: z.string(),
  billId: z.string().optional(),
  noteDate: z.coerce.date(),
  reason: z.string().trim().min(3).max(300),
  taxableAmount: z.coerce.number().positive(),
  gstRate: z.coerce.number().min(0).max(28).default(18),
  taxType: z.enum(['IGST', 'CGST_SGST']).default('IGST'),
  category: z.string().trim().max(80).optional(),
  awbNo: z.string().trim().max(40).optional(),
});
export type VendorNoteBody = z.infer<typeof vendorNoteBody>;

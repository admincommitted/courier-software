import { z } from 'zod';

export const KINDS = ['invoices', 'notes', 'receipts', 'bills', 'payments'] as const;
export type Kind = (typeof KINDS)[number];
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** Period and document kinds to export; used as query (preview) and body (export). */
export const exportQuery = z
  .object({
    companyId: z.string(),
    from: ymd,
    to: ymd,
    onlyNew: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).default(true),
    kinds: z.union([z.array(z.enum(KINDS)), z.string().transform((s) => s.split(',').filter(Boolean) as Kind[])]).default([...KINDS]),
  })
  .refine((q) => q.from <= q.to, { message: '"From" must be on or before "To"', path: ['from'] });
export type ExportQuery = z.infer<typeof exportQuery>;

const ledgerName = z.string().trim().min(1).max(200);
export const tallySettingsBody = z.object({
  tallyCompany: z.string().trim().max(200).default(''),
  salesLedger: ledgerName, cgstLedger: ledgerName, sgstLedger: ledgerName, igstLedger: ledgerName, roundOffLedger: ledgerName, nonTaxableLedger: ledgerName.default('Reimbursement Charges'),
  tdsReceivableLedger: ledgerName, purchaseLedger: ledgerName, inputGstLedger: ledgerName, tdsPayableLedger: ledgerName,
  bankLedgers: z.object({ CASH: ledgerName, CHEQUE: ledgerName, NEFT: ledgerName, UPI: ledgerName, CARD: ledgerName, OTHER: ledgerName }),
  voucherTypes: z.object({ sales: ledgerName, creditNote: ledgerName, debitNote: ledgerName, receipt: ledgerName, purchase: ledgerName, payment: ledgerName }),
});
export type TallySettingsBody = z.infer<typeof tallySettingsBody>;

export const tallyPartiesBody = z.object({
  customers: z.array(z.object({ id: z.string(), tallyLedger: z.string().trim().max(200).nullable() })).default([]),
  vendors: z.array(z.object({ id: z.string(), tallyLedger: z.string().trim().max(200).nullable() })).default([]),
});
export type TallyPartiesBody = z.infer<typeof tallyPartiesBody>;

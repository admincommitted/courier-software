import { z } from 'zod';
import { paymentMode } from '../accounts/accounts.validation';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const statementQuery = z.object({ from: day.optional(), to: day.optional() });
export type StatementQuery = z.infer<typeof statementQuery>;

export const walletListQuery = z.object({ q: z.string().trim().max(60).optional(), all: z.enum(['true', 'false']).optional() });
export type WalletListQuery = z.infer<typeof walletListQuery>;

export const walletSettingsBody = z.object({ walletEnabled: z.boolean(), walletLowAlert: z.coerce.number().min(0).max(1e9).default(0) });
export type WalletSettingsBody = z.infer<typeof walletSettingsBody>;

export const rechargeBody = z.object({
  amount: z.coerce.number().positive().max(1e9),
  mode: paymentMode,
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(300).optional(),
  receiptDate: z.coerce.date().optional(),
});
export type RechargeBody = z.infer<typeof rechargeBody>;

export const adjustBody = z.object({
  amount: z.coerce
    .number()
    .refine((v) => v !== 0, 'Amount can not be 0')
    .refine((v) => Math.abs(v) <= 1e9),
  remarks: z.string().trim().min(3).max(300),
});
export type AdjustBody = z.infer<typeof adjustBody>;

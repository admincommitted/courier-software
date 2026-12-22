import { z } from 'zod';
import { BillingSettingsSchema } from './billing';

/** PUT /customers/:id/billing-settings: the customer's billing switches (see ./billing.ts). */
export const billingSettingsBody = BillingSettingsSchema;
export type BillingSettingsBody = z.infer<typeof billingSettingsBody>;

/** POST /invoices/auto-run: run auto invoicing as if today were this India date. */
export const autoRunBody = z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export type AutoRunBody = z.infer<typeof autoRunBody>;

/** Deleted / cancelled records report. */
export const deletedQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), entity: z.string().optional() });
export type DeletedQuery = z.infer<typeof deletedQuery>;

import { z } from 'zod';

export const EInvoiceSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  /** documents dated on or after this day need an IRN */
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** make the IRN as soon as an invoice / note is saved */
  autoGenerate: z.boolean().default(true),
  /** turnover 10 crore or more: IRP refuses documents older than 30 days */
  thirtyDayRule: z.boolean().default(false),
  pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/, 'Pincode must be 6 digits').optional(),
  city: z.string().trim().max(50).optional(),
});
export type EInvoiceSettings = z.infer<typeof EInvoiceSettingsSchema>;

export const docKind = z.enum(['invoice', 'note']);
export type DocKind = z.infer<typeof docKind>;

export const cancelIrnBody = z.object({ reason: z.enum(['1', '2', '3', '4']), remark: z.string().trim().min(3).max(100) });
export type CancelIrnBody = z.infer<typeof cancelIrnBody>;

export const registerQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  state: z.enum(['PENDING', 'FAILED', 'GENERATED', 'CANCELLED', 'NOT_APPLICABLE']).optional(),
});
export type RegisterQuery = z.infer<typeof registerQuery>;

export const bulkGenerateBody = z.object({ docs: z.array(z.object({ kind: docKind, id: z.string() })).min(1).max(200) });
export type BulkGenerateBody = z.infer<typeof bulkGenerateBody>;

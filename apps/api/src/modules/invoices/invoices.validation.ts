import { z } from 'zod';

export const periodBody = z.object({
  customerId: z.string(),
  from: z.coerce.date(),
  to: z.coerce.date(),
  serviceId: z.string().optional(),
  shipmentIds: z.array(z.string()).optional(), // pick a subset; default = all unbilled in period
});
export type PeriodBody = z.infer<typeof periodBody>;

export const createInvoiceBody = periodBody.extend({ seriesId: z.string(), invoiceDate: z.coerce.date().optional() });
export type CreateInvoiceBody = z.infer<typeof createInvoiceBody>;

export const listInvoicesQuery = z.object({ customerId: z.string().optional(), status: z.enum(['DRAFT', 'FINAL', 'CANCELLED']).optional() });
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuery>;

export const printQuery = z.object({ layout: z.string().trim().max(20).optional() });
export type PrintQuery = z.infer<typeof printQuery>;

export const lockAllBody = z.object({ customerId: z.string().optional(), to: z.coerce.date().optional() });
export type LockAllBody = z.infer<typeof lockAllBody>;

export const reasonBody = z.object({ reason: z.string().trim().min(3) });
export type ReasonBody = z.infer<typeof reasonBody>;

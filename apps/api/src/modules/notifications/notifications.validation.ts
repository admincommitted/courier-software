import { z } from 'zod';

export const templateUpdateBody = z.object({
  active: z.boolean().optional(),
  subject: z.string().trim().max(200).nullable().optional(),
  body: z.string().trim().min(1).max(2000).optional(),
  providerTemplateId: z.string().trim().max(120).nullable().optional().transform((v) => (v === '' ? null : v)),
});
export type TemplateUpdateBody = z.infer<typeof templateUpdateBody>;

export const testTemplateBody = z.object({ to: z.string().trim().min(3).max(200) });
export type TestTemplateBody = z.infer<typeof testTemplateBody>;

export const listNotificationsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  status: z.enum(['QUEUED', 'SENT', 'FAILED', 'SKIPPED']).optional(),
  channel: z.enum(['EMAIL', 'SMS', 'WHATSAPP']).optional(),
  event: z.string().optional(),
  shipmentId: z.string().optional(),
  customerId: z.string().optional(),
  q: z.string().trim().optional(),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuery>;

export const dashboardQuery = z.object({
  period: z.enum(['today', '7d', '30d', 'month', 'custom']).default('today'),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type DashboardQuery = z.infer<typeof dashboardQuery>;

export const awbPdfBody = z.object({ recipients: z.array(z.enum(['CUSTOMER', 'SHIPPER', 'CONSIGNEE'])).min(1).max(3) });
export type AwbPdfBody = z.infer<typeof awbPdfBody>;

export const notifySettingsBody = z.object({
  email: z.string().trim().max(300).optional().transform((v) => v || undefined),
  phone: z.string().trim().max(30).optional().transform((v) => v || undefined),
  off: z.array(z.string().trim().toUpperCase().max(60)).max(60).default([]),
});
export type NotifySettingsBody = z.infer<typeof notifySettingsBody>;

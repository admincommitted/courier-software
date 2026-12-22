import { z } from 'zod';

export const saveReportBody = z.object({
  name: z.string().trim().min(2).max(120),
  columns: z.array(z.string()).min(1).max(150),
  filters: z.record(z.string(), z.boolean()).default({}),
  roles: z.array(z.string()).default([]),
  portal: z.boolean().default(false),
  active: z.boolean().optional(),
  settings: z.object({ fixedColumns: z.array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().max(200).default('') })).max(10).default([]) }).default({ fixedColumns: [] }),
});
export type SaveReportBody = z.infer<typeof saveReportBody>;

export const runQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateField: z.enum(['booking', 'invoice', 'delivery', 'inscan', 'appointment']).default('booking'),
  customerId: z.string().optional(),
  serviceId: z.string().optional(),
  hubId: z.string().optional(),
  destCountry: z.string().length(2).optional(),
  awb: z.string().trim().max(2000).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
});
export type RunQuery = z.infer<typeof runQuery>;

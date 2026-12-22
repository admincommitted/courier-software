import { z } from 'zod';

export const fixedReportQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  customerId: z.string().optional(),
  serviceId: z.string().optional(),
  vendorId: z.string().optional(),
  hubId: z.string().optional(),
  companyId: z.string().optional(),
  salesmanId: z.string().optional(),
  awb: z.string().trim().max(5000).optional(),
  manifest: z.string().trim().max(40).optional(), // manifest no. or run no.
  dest: z.string().trim().max(60).optional(), // destination country code or city
  /** comma-separated option keys that are ticked */
  options: z.string().optional(),
});
export type FixedReportQuery = z.infer<typeof fixedReportQuery>;

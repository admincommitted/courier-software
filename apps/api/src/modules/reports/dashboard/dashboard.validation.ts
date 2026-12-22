import { z } from 'zod';
import { todayIst, ymd } from '../reports.validation';

export const dashboardQuery = z
  .object({
    from: ymd.default(() => todayIst().slice(0, 8) + '01'),
    to: ymd.default(todayIst),
    hubId: z.string().optional(),
    serviceId: z.string().optional(),
    customerId: z.string().optional(),
  })
  .refine((r) => r.from <= r.to, { message: '"From" must be on or before "To"', path: ['from'] })
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000, { message: 'Pick at most about 13 months at a time', path: ['to'] });
export type DashboardQuery = z.infer<typeof dashboardQuery>;

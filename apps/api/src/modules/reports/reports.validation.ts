import { z } from 'zod';
import { istDay } from './aggregate';

export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const todayIst = () => istDay(new Date());
const monthStartIst = () => todayIst().slice(0, 8) + '01';

/** From / to (India dates), this month by default, at most about 13 months. */
export const rangeQuery = z
  .object({ from: ymd.default(monthStartIst), to: ymd.default(todayIst) })
  .refine((r) => r.from <= r.to, { message: '"From" must be on or before "To"', path: ['from'] })
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000, { message: 'Pick at most about 13 months at a time', path: ['to'] });

export const MIS_GROUPS = ['day', 'month', 'customer', 'service', 'vendor', 'destination', 'hub', 'status'] as const;

export const misQuery = z.intersection(
  rangeQuery,
  z.object({
    groupBy: z.enum(MIS_GROUPS).default('day'),
    customerId: z.string().optional(),
    serviceId: z.string().optional(),
    hubId: z.string().optional(),
    invoiced: z.enum(['true', 'false']).optional(),
  }),
);
export type MisQuery = z.infer<typeof misQuery>;

export const registerQuery = z.intersection(
  rangeQuery,
  z.object({ customerId: z.string().optional(), serviceId: z.string().optional(), hubId: z.string().optional(), status: z.string().optional() }),
);
export type RegisterQuery = z.infer<typeof registerQuery>;

export const salesQuery = z.intersection(rangeQuery, z.object({ customerId: z.string().optional() }));
export type SalesQuery = z.infer<typeof salesQuery>;

export const pendingQuery = z.object({ hubId: z.string().optional(), minDays: z.coerce.number().int().min(0).max(365).default(0) });
export type PendingQuery = z.infer<typeof pendingQuery>;

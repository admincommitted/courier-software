import { z } from 'zod';

/** An event typed by the office on the AWB tracking tab. */
export const manualEventBody = z.object({
  code: z.enum(['PICKED_UP', 'IN_TRANSIT', 'CUSTOMS', 'ARRIVED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'ON_HOLD', 'RTO', 'OTHER']),
  description: z.string().trim().min(2).max(300),
  location: z.string().trim().max(100).optional(),
  eventAt: z.coerce.date().optional(),
});
export type ManualEventBody = z.infer<typeof manualEventBody>;

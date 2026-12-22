import { z } from 'zod';

const charge = z.object({ name: z.string().trim().min(1).max(40), amount: z.coerce.number().min(-1_000_000).max(10_000_000) });

export const vendorCostBody = z.object({
  vendorWeight: z.coerce.number().min(0).max(100_000).nullish(),
  /** Empty list clears the actual cost; profit then uses the rate-card purchase cost. */
  charges: z.array(charge).max(20),
});
export type VendorCostBody = z.infer<typeof vendorCostBody>;

export const vendorCostImportBody = z.object({ csv: z.string().min(1).max(5_000_000), dryRun: z.boolean().default(false) });
export type VendorCostImportBody = z.infer<typeof vendorCostImportBody>;

export const rangeQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  customerId: z.string().optional(),
  vendorId: z.string().optional(),
});
export type RangeQuery = z.infer<typeof rangeQuery>;

export const profitQuery = rangeQuery.extend({ lossOnly: z.enum(['true', 'false']).optional() });
export type ProfitQuery = z.infer<typeof profitQuery>;

export const weightQuery = rangeQuery.extend({ minDiff: z.coerce.number().min(0).default(0.01) });
export type WeightQuery = z.infer<typeof weightQuery>;

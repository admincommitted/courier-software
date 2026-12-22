import { z } from 'zod';
import { optStr } from '../operations.validation';

export const comparisonBody = z.object({
  kind: z.enum(['WEIGHT', 'CHARGE']),
  referenceNo: z.string().trim().min(1).max(60),
  vendorId: z.string().optional(),
  notes: optStr(300),
  csv: z.string().min(5).max(5_000_000),
  /** tolerance: kg for weight, rupees for charge */
  tolerance: z.coerce.number().min(0).max(100_000).optional(),
});
export type ComparisonBody = z.infer<typeof comparisonBody>;

export const listComparisonsQuery = z.object({ kind: z.enum(['WEIGHT', 'CHARGE']).optional(), q: z.string().optional() });
export type ListComparisonsQuery = z.infer<typeof listComparisonsQuery>;

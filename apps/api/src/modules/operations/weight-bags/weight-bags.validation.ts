import { z } from 'zod';
import { ymd } from '../operations.validation';

export const listWeightBagsQuery = z.object({ from: ymd.optional(), to: ymd.optional(), q: z.string().trim().max(40).optional() });
export type ListWeightBagsQuery = z.infer<typeof listWeightBagsQuery>;

export const bagWeightsBody = z.object({ bags: z.array(z.object({ id: z.string(), scaleWeight: z.coerce.number().min(0).max(100_000).nullable() })).min(1).max(500) });
export type BagWeightsBody = z.infer<typeof bagWeightsBody>;

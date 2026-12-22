import { z } from 'zod';

export const weightRuleBody = z
  .object({
    customerId: z.string().nullish(),
    serviceId: z.string().nullish(),
    docType: z.enum(['ALL', 'DOX', 'NDOX']).default('ALL'),
    volumetricDivisor: z.coerce.number().int().min(0).max(100_000).nullish(),
    rounding: z.coerce.number().min(0).max(10).nullish(),
    multiplier: z.coerce.number().min(0.01).max(10).default(1),
    volDiscountPercent: z.coerce.number().min(0).max(100).default(0),
    halfWeight: z.boolean().default(false),
    lineWise: z.boolean().default(false),
    minWeight: z.coerce.number().min(0).max(100_000).nullish(),
    active: z.boolean().default(true),
    note: z.string().trim().max(200).nullish(),
  })
  .refine((r) => r.customerId || r.serviceId, { message: 'Pick a customer, a service or both', path: ['customerId'] });
export type WeightRuleBody = z.infer<typeof weightRuleBody>;

export const listWeightRulesQuery = z.object({ customerId: z.string().optional(), serviceId: z.string().optional() });
export type ListWeightRulesQuery = z.infer<typeof listWeightRulesQuery>;

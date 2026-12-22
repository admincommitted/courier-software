import { z } from 'zod';
import { patchOf } from '../../../utils/zod';
import { SalesBillingSchema } from '../../shipments/shipments.schemas';

export const chargeMasterBody = z.object({
  code: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(100),
  basis: z.enum(['FIXED', 'PER_KG', 'PERCENT']).default('FIXED'),
  defaultAmount: z.coerce.number().min(0).default(0),
  applyFsc: z.boolean().default(false),
  taxable: z.boolean().default(true),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
  sac: z.string().trim().max(10).optional().nullable(),
  applyFscPurchase: z.boolean().default(false),
  isManual: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  customerOptional: z.boolean().default(false),
  vendorOptional: z.boolean().default(false),
  specialService: z.boolean().default(false),
  editableName: z.boolean().default(false),
  hideInInvoice: z.boolean().default(false),
  showOnAwb: z.boolean().default(true),
  showInDutyInvoice: z.boolean().default(false),
  drsAttemptCharge: z.boolean().default(false),
});
export type ChargeMasterBody = z.infer<typeof chargeMasterBody>;

export const updateChargeMasterBody = patchOf(chargeMasterBody);
export type UpdateChargeMasterBody = z.infer<typeof updateChargeMasterBody>;

export const salesBillingPreviewBody = z.object({
  base: z.object({
    chargeableWeight: z.coerce.number().min(0),
    freight: z.coerce.number().min(0),
    fscPercent: z.coerce.number().min(0),
    charges: z.array(z.object({ code: z.string(), name: z.string(), amount: z.coerce.number(), applyFsc: z.boolean().optional(), taxable: z.boolean().optional() })).default([]),
  }),
  override: SalesBillingSchema.nullish(),
});
export type SalesBillingPreviewBody = z.infer<typeof salesBillingPreviewBody>;

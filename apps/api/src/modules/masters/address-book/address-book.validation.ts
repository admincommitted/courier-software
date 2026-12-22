import { z } from 'zod';
import { fmtRequired, pincodeIssue } from '../../../utils/validators';
import { patchOf } from '../../../utils/zod';
import { AddressFields, addressRefine } from '../../shipments/shipments.schemas';
import { KYC_TYPES } from '../../shipments/validation';

const entryFields = AddressFields.extend({
  kind: z.enum(['SHIPPER', 'CONSIGNEE']),
  code: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  kycType: z.enum(KYC_TYPES).nullish(),
  kycNumber: z.string().trim().max(40).nullish(),
});

/** A saved shipper / consignee of a customer. */
export const entryBody = entryFields.superRefine(addressRefine);
export type EntryBody = z.infer<typeof entryBody>;

export const updateEntryBody = patchOf(entryFields).extend({ active: z.boolean().optional() });
export type UpdateEntryBody = Partial<EntryBody> & { active?: boolean };

export const searchQuery = z.object({ kind: z.enum(['SHIPPER', 'CONSIGNEE']).optional(), q: z.string().trim().max(60).optional() });
export type SearchQuery = z.infer<typeof searchQuery>;

export const pincodeBody = z
  .object({
    country: z.preprocess((v) => (v === undefined || v === '' ? 'IN' : v), fmtRequired('country')),
    pincode: z.string().trim().min(3).max(12).transform((s) => s.toUpperCase()),
    city: z.string().trim().min(1).max(80),
    state: z.string().trim().max(80).nullish(),
    hubCode: z.string().trim().max(20).nullish(),
    oda: z.boolean().default(false),
    serviceable: z.boolean().default(true),
    code: z.string().trim().max(20).nullish(),
    district: z.string().trim().max(80).nullish(),
    brandingPickup: z.boolean().default(false),
    brandingDelivery: z.boolean().default(false),
    zoneCodes: z.string().trim().max(200).nullish(),
    active: z.boolean().default(true),
  })
  .superRefine((p, ctx) => {
    const issue = pincodeIssue(p.country, p.pincode);
    if (issue) ctx.addIssue({ code: 'custom', path: ['pincode'], message: issue });
  });
export type PincodeBody = z.infer<typeof pincodeBody>;

export const pincodeSearchQuery = z.object({ q: z.string().trim().max(40).optional(), oda: z.enum(['true', 'false']).optional() });
export type PincodeSearchQuery = z.infer<typeof pincodeSearchQuery>;


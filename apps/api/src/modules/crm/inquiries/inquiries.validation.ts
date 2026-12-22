import { z } from 'zod';
import { patchOf } from '../../../utils/zod';
import { INQ_STATUSES, SOURCES } from '../crm.helpers';
import { bool, csvList, optEmail, optStr, str } from '../crm.validation';

const country = z.string().trim().length(2).toUpperCase();

const inquiryFields = z.object({
  source: z.enum(SOURCES),
  companyName: str(160).min(1),
  contactName: str(120).min(1),
  phone: str(30).min(5),
  email: optEmail,
  city: optStr(80),
  state: optStr(80),
  requirement: optStr(4000),
  destinations: z.array(country),
  monthlyShipments: z.coerce.number().int().min(0).optional().nullable(),
  monthlyWeightKg: z.coerce.number().min(0).optional().nullable(),
  expectedRevenue: z.coerce.number().min(0).optional().nullable(),
  assignedToId: z.string().optional().nullable(),
});

export const inquiryCreateBody = inquiryFields.extend({ source: z.enum(SOURCES).default('PHONE'), destinations: z.array(country).default([]) });
export type InquiryCreateBody = z.infer<typeof inquiryCreateBody>;

// No defaults here: a PATCH must not reset fields it doesn't send.
export const inquiryUpdateBody = patchOf(inquiryFields).extend({
  status: z.enum(INQ_STATUSES).optional(),
  quotedNote: optStr(2000),
  lostReason: optStr(500),
});
export type InquiryUpdateBody = z.infer<typeof inquiryUpdateBody>;

export const inquiryListQuery = z.object({ status: csvList(INQ_STATUSES), assignedToId: z.string().optional(), mine: bool, q: z.string().trim().optional() });
export type InquiryListQuery = z.infer<typeof inquiryListQuery>;

export const convertBody = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((s) => s.toUpperCase()),
  billingCompanyId: z.string().optional(),
  creditLimit: z.coerce.number().min(0).default(0),
  gstin: optStr(20),
  address: optStr(500),
});
export type ConvertBody = z.infer<typeof convertBody>;

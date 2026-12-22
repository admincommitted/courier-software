import { z } from 'zod';

/** Empty text counts as "clear this value" (null). */
const blankToNull = (max: number, re?: RegExp) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), (re ? z.string().trim().regex(re, 'Use letters, digits and _ only') : z.string().trim()).max(max).nullable()).optional();

export const mappingUpdateBody = z.object({
  carrierServiceCode: blankToNull(40),
  credentialProfile: blankToNull(40, /^[A-Za-z0-9_]+$/),
  apiDoxCode: blankToNull(20),
  apiNonDoxCode: blankToNull(20),
  apiEnvelopeCode: blankToNull(20),
  autoBook: z.boolean().optional(),
});
export type MappingUpdateBody = z.infer<typeof mappingUpdateBody>;

import { z } from 'zod';

const partBody = z.object({
  pieces: z.coerce.number().int().min(1).max(10_000),
  weight: z.coerce.number().positive().max(100_000),
  forwardingNo: z.string().trim().max(40).optional(),
  remarks: z.string().trim().max(200).optional(),
});
export const splitBody = z.object({ parts: z.array(partBody).min(2).max(50) });
export type SplitBody = z.infer<typeof splitBody>;

export const updatePartBody = z.object({
  forwardingNo: z.string().trim().max(40).nullable().optional(),
  remarks: z.string().trim().max(200).nullable().optional(),
  weight: z.coerce.number().positive().max(100_000).optional(),
});
export type UpdatePartBody = z.infer<typeof updatePartBody>;

import { z } from 'zod';
import { PageQuery } from '../../../utils/pagination';
import { patchOf } from '../../../utils/zod';

export const listQuery = PageQuery.extend({ q: z.string().trim().max(100).optional(), active: z.enum(['true', 'false']).optional() });
export type ListQuery = z.infer<typeof listQuery>;

/** One record of a small master; `data` holds the type's extra fields (see ../master-types.ts). */
export const recordBody = z.object({
  code: z.string().trim().max(60).optional().nullable(),
  name: z.string().trim().min(1).max(300),
  active: z.boolean().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type RecordBody = z.infer<typeof recordBody>;

export const updateRecordBody = patchOf(recordBody);
export type UpdateRecordBody = Partial<RecordBody>;

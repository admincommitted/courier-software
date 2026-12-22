import { z } from 'zod';
import { PageQuery } from '../../utils/pagination';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Filters of the audit log list / CSV. */
export const logQuery = PageQuery.extend({
  userId: z.string().optional(), entity: z.string().optional(), entityId: z.string().optional(), action: z.string().optional(),
  from: day.optional(), to: day.optional(),
  q: z.string().trim().max(80).optional(),
});
export type LogQuery = z.infer<typeof logQuery>;

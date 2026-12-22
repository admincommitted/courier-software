import { z } from 'zod';
import { patchOf } from '../../../utils/zod';
import { PRIORITIES, TASK_STATUSES } from '../crm.helpers';
import { bool, csvList, optStr, str } from '../crm.validation';

export const taskCreateBody = z.object({
  title: str(200).min(2),
  description: optStr(4000),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  dueAt: z.coerce.date().optional().nullable(),
  assignedToId: z.string().optional(),
});
export type TaskCreateBody = z.infer<typeof taskCreateBody>;

export const taskUpdateBody = patchOf(taskCreateBody).extend({ status: z.enum(TASK_STATUSES).optional() });
export type TaskUpdateBody = z.infer<typeof taskUpdateBody>;

export const taskListQuery = z.object({ status: csvList(TASK_STATUSES), mine: bool, assignedToId: z.string().optional(), createdByMe: bool });
export type TaskListQuery = z.infer<typeof taskListQuery>;

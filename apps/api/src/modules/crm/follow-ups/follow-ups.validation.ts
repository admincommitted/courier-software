import { z } from 'zod';
import { MODES } from '../crm.helpers';
import { bool, str } from '../crm.validation';

export const followUpCreateBody = z
  .object({
    inquiryId: z.string().optional(),
    customerId: z.string().optional(),
    ticketId: z.string().optional(),
    dueAt: z.coerce.date(),
    mode: z.enum(MODES).default('CALL'),
    purpose: str(300).min(2),
    assignedToId: z.string().optional(),
  })
  .refine((b) => b.inquiryId || b.customerId || b.ticketId, { message: 'Link the follow-up to an inquiry, customer or ticket' });
export type FollowUpCreateBody = z.infer<typeof followUpCreateBody>;

export const followUpDoneBody = z.object({
  outcome: str(2000).min(2),
  next: z.object({ dueAt: z.coerce.date(), mode: z.enum(MODES).default('CALL'), purpose: str(300).min(2) }).optional(),
});
export type FollowUpDoneBody = z.infer<typeof followUpDoneBody>;

export const followUpListQuery = z.object({
  when: z.enum(['overdue', 'today', 'upcoming', 'open', 'done']).optional(),
  mine: bool,
  assignedToId: z.string().optional(),
  inquiryId: z.string().optional(),
  customerId: z.string().optional(),
  ticketId: z.string().optional(),
});
export type FollowUpListQuery = z.infer<typeof followUpListQuery>;

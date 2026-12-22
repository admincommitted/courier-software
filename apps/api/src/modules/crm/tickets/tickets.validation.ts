import { z } from 'zod';
import { CATEGORIES, PRIORITIES, TICKET_STATUSES } from '../crm.helpers';
import { bool, csvList, optEmail, optStr, str } from '../crm.validation';

export const ticketCreateBody = z.object({
  customerId: z.string().optional(),
  awbNo: z.string().trim().toUpperCase().optional(),
  category: z.enum(CATEGORIES),
  subType: optStr(80),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  subject: str(200).min(3),
  description: optStr(4000),
  contactName: optStr(120),
  contactPhone: optStr(30),
  contactEmail: optEmail,
  assignedToId: z.string().optional(),
});
export type TicketCreateBody = z.infer<typeof ticketCreateBody>;

export const ticketUpdateBody = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  subType: optStr(80),
  assignedToId: z.string().nullable().optional(),
  resolution: optStr(4000),
});
export type TicketUpdateBody = z.infer<typeof ticketUpdateBody>;

export const ticketListQuery = z.object({
  status: csvList(TICKET_STATUSES),
  category: z.enum(CATEGORIES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assignedToId: z.string().optional(),
  customerId: z.string().optional(),
  mine: bool,
  overdue: bool,
  unassigned: bool,
  q: z.string().trim().optional(),
});
export type TicketListQuery = z.infer<typeof ticketListQuery>;

export const ticketCommentBody = z.object({ body: str(4000).min(1), internal: z.boolean().default(false) });
export type TicketCommentBody = z.infer<typeof ticketCommentBody>;

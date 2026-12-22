import { BadRequestError } from '../../core/http';
import { prisma } from '../../lib/prisma';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';

export const CATEGORIES = ['DELAY', 'DAMAGE', 'LOST', 'SHORT_DELIVERY', 'WRONG_DELIVERY', 'PICKUP', 'BILLING', 'CUSTOMS', 'OTHER'] as const;
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED'] as const;
export const OPEN_TICKET: string[] = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'];
export const INQ_STATUSES = ['NEW', 'CONTACTED', 'QUOTED', 'NEGOTIATION', 'WON', 'LOST'] as const;
export const OPEN_INQ: string[] = ['NEW', 'CONTACTED', 'QUOTED', 'NEGOTIATION'];
export const SOURCES = ['WALK_IN', 'PHONE', 'WEBSITE', 'EMAIL', 'WHATSAPP', 'REFERRAL', 'EXISTING_CUSTOMER', 'OTHER'] as const;
export const MODES = ['CALL', 'VISIT', 'MEETING', 'EMAIL', 'WHATSAPP'] as const;
export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;

/** Hours to resolve a ticket, by priority. */
export const SLA_HOURS: Record<Priority, number> = { URGENT: 4, HIGH: 24, MEDIUM: 48, LOW: 72 };
export const slaDue = (from: Date, p: Priority) => new Date(from.getTime() + SLA_HOURS[p] * 3_600_000);

export const userBrief = { select: { id: true, name: true } } as const;
export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const endOfToday = () => new Date(startOfDay().getTime() + 86_400_000);

/** Can this user touch work assigned to someone else? */
export const manages = (user: AuthUser) => hasPermission(user.permissions, 'crm:update');

/** Staff user to assign work to: active and not a customer-portal login. Returns the user's name. */
export async function assertStaff(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { active: true, customerId: true, name: true } });
  if (!u || !u.active || u.customerId) throw new BadRequestError('Assign to an active staff user');
  return u.name;
}

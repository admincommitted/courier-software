import { prisma, type Prisma } from '../../lib/prisma';
import { money } from '../../utils/money';
import type { AuthUser } from '../auth/auth.types';
import { endOfToday, OPEN_INQ, OPEN_TICKET, startOfDay, TICKET_STATUSES } from './crm.helpers';

export { TicketsService, ticketsService } from './tickets/tickets.service';
export { InquiriesService, inquiriesService } from './inquiries/inquiries.service';
export { FollowUpsService, followUpsService } from './follow-ups/follow-ups.service';
export { TasksService, tasksService } from './tasks/tasks.service';
export { SLA_HOURS, slaDue } from './crm.helpers';

/** CRM dashboard: tickets, sales pipeline, the user's follow-ups and tasks. */
export class CrmService {
  async summary(user: AuthUser) {
    const now = new Date();
    const since90 = new Date(now.getTime() - 90 * 86_400_000);
    const since30 = new Date(now.getTime() - 30 * 86_400_000);
    const scope: Prisma.TicketWhereInput = user.customerId ? { customerId: user.customerId } : {};
    const [byStatus, overdue, unassigned, mineOpen, byCategory, pipeline, won, lost, fuToday, fuOverdue, tasksOpen, tasksOverdue] = await Promise.all([
      prisma.ticket.groupBy({ by: ['status'], where: scope, _count: true }),
      prisma.ticket.count({ where: { ...scope, status: { in: OPEN_TICKET }, dueAt: { lt: now } } }),
      prisma.ticket.count({ where: { ...scope, status: { in: OPEN_TICKET }, assignedToId: null } }),
      prisma.ticket.count({ where: { status: { in: OPEN_TICKET }, assignedToId: user.id } }),
      prisma.ticket.groupBy({ by: ['category'], where: { ...scope, createdAt: { gte: since30 } }, _count: true }),
      prisma.inquiry.groupBy({ by: ['status'], where: { status: { in: OPEN_INQ } }, _count: true, _sum: { expectedRevenue: true } }),
      prisma.inquiry.count({ where: { status: 'WON', updatedAt: { gte: since90 } } }),
      prisma.inquiry.count({ where: { status: 'LOST', updatedAt: { gte: since90 } } }),
      prisma.followUp.count({ where: { assignedToId: user.id, doneAt: null, dueAt: { gte: startOfDay(), lt: endOfToday() } } }),
      prisma.followUp.count({ where: { assignedToId: user.id, doneAt: null, dueAt: { lt: startOfDay() } } }),
      prisma.task.count({ where: { assignedToId: user.id, status: { in: ['TODO', 'IN_PROGRESS'] } } }),
      prisma.task.count({ where: { assignedToId: user.id, status: { in: ['TODO', 'IN_PROGRESS'] }, dueAt: { lt: now } } }),
    ]);
    const count = (rows: { _count: number }[]) => rows.reduce((s, r) => s + r._count, 0);
    return {
      tickets: {
        byStatus: Object.fromEntries(TICKET_STATUSES.map((s) => [s, byStatus.find((r) => r.status === s)?._count ?? 0])),
        open: count(byStatus.filter((r) => OPEN_TICKET.includes(r.status))),
        overdue,
        unassigned,
        mineOpen,
        last30ByCategory: Object.fromEntries(byCategory.map((r) => [r.category, r._count])),
      },
      inquiries: {
        byStage: Object.fromEntries(OPEN_INQ.map((s) => [s, pipeline.find((r) => r.status === s)?._count ?? 0])),
        pipelineValue: money(pipeline.reduce((s, r) => s + Number(r._sum.expectedRevenue ?? 0), 0)),
        won90: won,
        lost90: lost,
        conversionRate90: won + lost ? Math.round((won / (won + lost)) * 100) : null,
      },
      followUps: { today: fuToday, overdue: fuOverdue },
      tasks: { open: tasksOpen, overdue: tasksOverdue },
    };
  }
}

export const crmService = new CrmService();

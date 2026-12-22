import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma, type Prisma } from '../../../lib/prisma';
import type { AuthUser } from '../../auth/auth.types';
import { assertStaff, endOfToday, manages, startOfDay, userBrief } from '../crm.helpers';
import type { FollowUpCreateBody, FollowUpDoneBody, FollowUpListQuery } from './follow-ups.validation';

/** Planned calls / visits on an inquiry, customer or ticket. */
export class FollowUpsService {
  async create(b: FollowUpCreateBody, user: AuthUser) {
    const assignedToId = b.assignedToId ?? user.id;
    if (assignedToId !== user.id) {
      if (!manages(user)) throw new ForbiddenError('You can only plan follow-ups for yourself');
      await assertStaff(assignedToId);
    }
    // A NEW lead becomes CONTACTED when its first follow-up is marked done, not here.
    return prisma.followUp.create({ data: { ...b, assignedToId, createdById: user.id } });
  }

  async list(q: FollowUpListQuery, user: AuthUser) {
    const now = new Date();
    const when: Record<string, Prisma.FollowUpWhereInput> = {
      overdue: { doneAt: null, dueAt: { lt: startOfDay() } },
      today: { doneAt: null, dueAt: { gte: startOfDay(), lt: endOfToday() } },
      upcoming: { doneAt: null, dueAt: { gte: endOfToday() } },
      open: { doneAt: null },
      done: { doneAt: { not: null } },
    };
    // People without crm:update only see their own.
    const owner = q.mine || !manages(user) ? user.id : q.assignedToId;
    const rows = await prisma.followUp.findMany({
      where: { AND: [q.when ? when[q.when] : {}, { assignedToId: owner, inquiryId: q.inquiryId, customerId: q.customerId, ticketId: q.ticketId }] },
      orderBy: q.when === 'done' ? { doneAt: 'desc' } : { dueAt: 'asc' },
      take: 500,
      include: {
        assignedTo: userBrief,
        inquiry: { select: { id: true, inquiryNo: true, companyName: true, phone: true, status: true } },
        customer: { select: { id: true, code: true, name: true, phone: true } },
        ticket: { select: { id: true, ticketNo: true, subject: true } },
      },
    });
    return rows.map((r) => ({ ...r, overdue: !r.doneAt && r.dueAt < now }));
  }

  async done(id: string, b: FollowUpDoneBody, user: AuthUser) {
    const f = await prisma.followUp.findUnique({ where: { id }, include: { inquiry: { select: { status: true } } } });
    if (!f) throw new NotFoundError('Follow-up not found');
    if (f.assignedToId !== user.id && !manages(user)) throw new ForbiddenError('This follow-up is assigned to someone else');
    if (f.doneAt) throw new BadRequestError('Already done');
    return prisma.$transaction(async (tx) => {
      const updated = await tx.followUp.update({ where: { id }, data: { doneAt: new Date(), outcome: b.outcome } });
      if (f.inquiryId && f.inquiry?.status === 'NEW') await tx.inquiry.update({ where: { id: f.inquiryId }, data: { status: 'CONTACTED' } });
      if (b.next) {
        await tx.followUp.create({
          data: { inquiryId: f.inquiryId, customerId: f.customerId, ticketId: f.ticketId, assignedToId: f.assignedToId, createdById: user.id, ...b.next },
        });
      }
      return updated;
    });
  }
}

export const followUpsService = new FollowUpsService();

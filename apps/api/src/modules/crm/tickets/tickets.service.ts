import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma, type Prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { yymmdd } from '../../../utils/scope';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { assertStaff, OPEN_TICKET, slaDue, userBrief } from '../crm.helpers';
import type { TicketCommentBody, TicketCreateBody, TicketListQuery, TicketUpdateBody } from './tickets.validation';

const isOverdue = (t: { status: string; dueAt: Date }, now = new Date()) => OPEN_TICKET.includes(t.status) && t.dueAt < now;

/** Complaints. Portal users (customerId on the login) see and raise only their own company's tickets. */
export class TicketsService {
  /** Portal users see only their own company's tickets. */
  private scope(user: AuthUser): Prisma.TicketWhereInput {
    return user.customerId ? { customerId: user.customerId } : {};
  }

  async create(b: TicketCreateBody, user: AuthUser) {
    let customerId = user.customerId ?? b.customerId ?? null;
    let shipmentId: string | null = null;
    if (b.awbNo) {
      const s = await prisma.shipment.findFirst({ where: { OR: [{ awbNo: b.awbNo }, { forwardingNo: b.awbNo }] }, select: { id: true, customerId: true } });
      if (!s || (user.customerId && s.customerId !== user.customerId)) throw new BadRequestError(`AWB ${b.awbNo} not found`);
      if (customerId && customerId !== s.customerId) throw new BadRequestError('This AWB belongs to another customer');
      customerId = s.customerId;
      shipmentId = s.id;
    }
    if (b.assignedToId) {
      if (user.customerId) throw new ForbiddenError('Forbidden');
      await assertStaff(b.assignedToId);
    }
    const now = new Date();
    const t = await prisma.$transaction(async (tx) => {
      const ticketNo = await nextNumber(tx, `TK${yymmdd()}`, 3);
      return tx.ticket.create({
        data: {
          ticketNo, customerId, shipmentId, category: b.category, subType: b.subType, priority: b.priority, subject: b.subject,
          description: b.description, contactName: b.contactName, contactPhone: b.contactPhone, contactEmail: b.contactEmail,
          assignedToId: b.assignedToId, dueAt: slaDue(now, b.priority), createdById: user.id,
          comments: { create: { userId: user.id, userName: user.name, body: 'Ticket opened', system: true } },
        },
      });
    });
    await audit(prisma, user.id, 'ticket', t.id, 'create');
    return this.get(t.id, user);
  }

  async list(q: TicketListQuery, user: AuthUser) {
    const now = new Date();
    const where: Prisma.TicketWhereInput = {
      AND: [
        this.scope(user),
        q.status ? { status: { in: q.status } } : {},
        q.category ? { category: q.category } : {},
        q.priority ? { priority: q.priority } : {},
        q.customerId ? { customerId: q.customerId } : {},
        q.assignedToId ? { assignedToId: q.assignedToId } : {},
        q.mine ? { assignedToId: user.id } : {},
        q.unassigned ? { assignedToId: null } : {},
        q.overdue ? { dueAt: { lt: now }, status: { in: OPEN_TICKET } } : {},
        q.q
          ? { OR: [{ ticketNo: { contains: q.q } }, { subject: { contains: q.q } }, { shipment: { awbNo: { contains: q.q.toUpperCase() } } }, { customer: { name: { contains: q.q } } }] }
          : {},
      ],
    };
    const items = await prisma.ticket.findMany({
      where,
      orderBy: [{ dueAt: 'asc' }],
      take: 500,
      include: { customer: { select: { id: true, code: true, name: true } }, shipment: { select: { awbNo: true } }, assignedTo: userBrief, _count: { select: { comments: true } } },
    });
    return items.map((t) => ({ ...t, overdue: isOverdue(t, now) }));
  }

  async get(id: string, user: AuthUser) {
    const t = await prisma.ticket.findFirst({
      where: { AND: [{ OR: [{ id }, { ticketNo: id }] }, this.scope(user)] },
      include: {
        customer: { select: { id: true, code: true, name: true, phone: true, email: true } },
        shipment: { select: { id: true, awbNo: true, status: true, destCountry: true, destCity: true, forwardingNo: true, bookingDate: true } },
        assignedTo: userBrief,
        comments: { where: user.customerId ? { internal: false } : {}, orderBy: { createdAt: 'asc' } },
        followUps: user.customerId ? false : { orderBy: { dueAt: 'asc' }, include: { assignedTo: userBrief } },
      },
    });
    if (!t) throw new NotFoundError('Ticket not found');
    return { ...t, overdue: isOverdue(t) };
  }

  async update(id: string, b: TicketUpdateBody, user: AuthUser) {
    const t = await this.get(id, user);
    const data: Prisma.TicketUncheckedUpdateInput = {};
    const notes: string[] = [];
    if (b.assignedToId !== undefined && b.assignedToId !== t.assignedToId) {
      const name = b.assignedToId ? await assertStaff(b.assignedToId) : 'nobody';
      data.assignedToId = b.assignedToId;
      notes.push(`Assigned to ${name}`);
      if (t.status === 'OPEN' && b.assignedToId && !b.status) data.status = 'IN_PROGRESS';
    }
    if (b.priority && b.priority !== t.priority) {
      data.priority = b.priority;
      data.dueAt = slaDue(t.createdAt, b.priority);
      notes.push(`Priority ${t.priority} → ${b.priority}`);
    }
    if (b.category && b.category !== t.category) {
      data.category = b.category;
      notes.push(`Category ${t.category} → ${b.category}`);
    }
    if (b.subType !== undefined && b.subType !== t.subType) data.subType = b.subType;
    if (b.resolution !== undefined) data.resolution = b.resolution;
    if (b.status && b.status !== t.status) {
      const resolution = b.resolution ?? t.resolution;
      if ((b.status === 'RESOLVED' || b.status === 'CLOSED') && !resolution) throw new BadRequestError('Write the resolution before resolving or closing');
      data.status = b.status;
      if (b.status === 'RESOLVED') data.resolvedAt = new Date();
      if (b.status === 'CLOSED') {
        data.closedAt = new Date();
        data.resolvedAt = t.resolvedAt ?? new Date();
      }
      if (OPEN_TICKET.includes(b.status)) {
        data.resolvedAt = null;
        data.closedAt = null;
      }
      notes.push(`Status ${t.status.replace(/_/g, ' ')} → ${b.status.replace(/_/g, ' ')}`);
    }
    if (!Object.keys(data).length) return t;
    await prisma.ticket.update({
      where: { id: t.id },
      data: { ...data, comments: notes.length ? { create: { userId: user.id, userName: user.name, body: notes.join(' · '), system: true } } : undefined },
    });
    await audit(prisma, user.id, 'ticket', t.id, 'update', b);
    return this.get(t.id, user);
  }

  async comment(id: string, b: TicketCommentBody, user: AuthUser) {
    const t = await this.get(id, user);
    if (user.customerId && b.internal) throw new ForbiddenError('Forbidden');
    await prisma.ticketComment.create({ data: { ticketId: t.id, userId: user.id, userName: user.name, body: b.body, internal: b.internal } });
    // The customer answered: back to the team.
    if (user.customerId && t.status === 'WAITING_CUSTOMER') await prisma.ticket.update({ where: { id: t.id }, data: { status: 'IN_PROGRESS' } });
    return this.get(t.id, user);
  }
}

export const ticketsService = new TicketsService();

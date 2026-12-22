import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma, toJson, type Prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { money } from '../../../utils/money';
import { yymmdd } from '../../../utils/scope';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { assertStaff, userBrief } from '../crm.helpers';
import type { ConvertBody, InquiryCreateBody, InquiryListQuery, InquiryUpdateBody } from './inquiries.validation';

/** Sales leads: from first call to quote, then won (customer master created) or lost. */
export class InquiriesService {
  async create(b: InquiryCreateBody, user: AuthUser) {
    if (b.assignedToId) await assertStaff(b.assignedToId);
    const inq = await prisma.$transaction(async (tx) => {
      const inquiryNo = await nextNumber(tx, `IQ${yymmdd()}`, 3);
      return tx.inquiry.create({ data: { ...b, destinations: toJson(b.destinations), assignedToId: b.assignedToId ?? user.id, inquiryNo, createdById: user.id } });
    });
    await audit(prisma, user.id, 'inquiry', inq.id, 'create');
    return this.get(inq.id);
  }

  list(q: InquiryListQuery, user: AuthUser) {
    return prisma.inquiry.findMany({
      where: {
        status: q.status ? { in: q.status } : undefined,
        assignedToId: q.mine ? user.id : q.assignedToId,
        OR: q.q ? [{ companyName: { contains: q.q } }, { contactName: { contains: q.q } }, { phone: { contains: q.q } }, { inquiryNo: { contains: q.q } }] : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        assignedTo: userBrief,
        customer: { select: { id: true, code: true } },
        followUps: { where: { doneAt: null }, orderBy: { dueAt: 'asc' }, take: 1, select: { dueAt: true, mode: true } },
      },
    });
  }

  async get(id: string) {
    const inq = await prisma.inquiry.findFirst({
      where: { OR: [{ id }, { inquiryNo: id }] },
      include: { assignedTo: userBrief, customer: { select: { id: true, code: true, name: true } }, followUps: { orderBy: { dueAt: 'desc' }, include: { assignedTo: userBrief } } },
    });
    if (!inq) throw new NotFoundError('Inquiry not found');
    return inq;
  }

  async update(id: string, b: InquiryUpdateBody, user: AuthUser) {
    const inq = await this.get(id);
    if (inq.status === 'WON') throw new BadRequestError('This inquiry is already converted to a customer');
    if (b.status === 'WON') throw new BadRequestError('Use "Convert to customer" to mark an inquiry won');
    if (b.status === 'LOST' && !(b.lostReason ?? inq.lostReason)) throw new BadRequestError('Give the reason it was lost');
    if (b.assignedToId) await assertStaff(b.assignedToId);
    await prisma.inquiry.update({ where: { id: inq.id }, data: { ...b, destinations: toJson(b.destinations) } as Prisma.InquiryUncheckedUpdateInput });
    await audit(prisma, user.id, 'inquiry', inq.id, 'update', b);
    return this.get(inq.id);
  }

  /** Won: creates the customer master from the inquiry. */
  async convert(id: string, b: ConvertBody, user: AuthUser) {
    const inq = await this.get(id);
    if (inq.customerId) throw new BadRequestError('Already converted');
    const [taken, firstCompany] = await Promise.all([
      prisma.customer.findUnique({ where: { code: b.code }, select: { id: true } }),
      b.billingCompanyId ? null : prisma.company.findFirst({ where: { active: true }, orderBy: { createdAt: 'asc' }, select: { id: true } }),
    ]);
    if (taken) throw new BadRequestError(`Customer code ${b.code} is taken`);
    const billingCompanyId = b.billingCompanyId ?? firstCompany?.id;
    const customer = await prisma.$transaction(async (tx) => {
      const c = await tx.customer.create({
        data: {
          code: b.code, name: inq.companyName, contactPerson: inq.contactName, phone: inq.phone, email: inq.email, city: inq.city, state: inq.state,
          gstin: b.gstin, address: b.address, creditLimit: money(b.creditLimit), billingCompanyId,
        },
      });
      await tx.inquiry.update({ where: { id: inq.id }, data: { status: 'WON', customerId: c.id, convertedAt: new Date() } });
      // Open follow-ups move to the new customer.
      await tx.followUp.updateMany({ where: { inquiryId: inq.id, doneAt: null }, data: { customerId: c.id } });
      return c;
    });
    await audit(prisma, user.id, 'inquiry', inq.id, 'convert', { customerId: customer.id });
    return { inquiry: await this.get(inq.id), customer };
  }
}

export const inquiriesService = new InquiriesService();

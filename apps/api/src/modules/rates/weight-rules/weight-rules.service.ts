import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import type { ListWeightRulesQuery, WeightRuleBody } from './weight-rules.validation';

const ruleData = (b: WeightRuleBody) => ({ ...b, customerId: b.customerId ?? null, serviceId: b.serviceId ?? null });

/** Weight rules (CFT contracts) per customer and/or service. */
export class WeightRulesService {
  list(q: ListWeightRulesQuery) {
    return prisma.weightRule.findMany({
      where: q,
      include: { customer: { select: { code: true, name: true } }, service: { select: { code: true, name: true, volumetricDivisor: true, weightRounding: true } } },
      orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** Only one active rule per customer + service + document type. */
  private async clash(b: WeightRuleBody, exceptId?: string) {
    if (!b.active) return;
    const same = await prisma.weightRule.findFirst({
      where: { active: true, customerId: b.customerId ?? null, serviceId: b.serviceId ?? null, docType: b.docType, id: exceptId ? { not: exceptId } : undefined },
      select: { id: true },
    });
    if (same) throw new BadRequestError('An active rule already exists for this customer, service and document type. Edit that one or switch it off.');
  }

  async create(b: WeightRuleBody, u: AuthUser) {
    await this.clash(b);
    const r = await prisma.weightRule.create({ data: ruleData(b) });
    await audit(prisma, u.id, 'weightRule', r.id, 'create', b);
    return r;
  }

  async update(id: string, b: WeightRuleBody, u: AuthUser) {
    if (!(await prisma.weightRule.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundError('Not Found');
    await this.clash(b, id);
    const r = await prisma.weightRule.update({ where: { id }, data: ruleData(b) });
    await audit(prisma, u.id, 'weightRule', id, 'update', b);
    return r;
  }
}

export const weightRulesService = new WeightRulesService();

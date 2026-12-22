import { BadRequestError, NotFoundError } from '../../../core/http';
import { Prisma, prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { D } from '../../../utils/money';
import type { AuthUser } from '../../auth/auth.types';
import { istRange } from '../../reports/aggregate';
import type { BagWeightsBody, ListWeightBagsQuery } from './weight-bags.validation';

/** AWB count, pieces and actual weight of the AWBs in each bag, summed in the database. */
async function bagTotals(bagIds: string[]) {
  if (!bagIds.length) return new Map<string, { awbs: number; pieces: number; weight: Prisma.Decimal }>();
  const rows = await prisma.shipment.groupBy({ by: ['bagId'], where: { bagId: { in: bagIds } }, _count: { _all: true }, _sum: { pieces: true, actualWeight: true } });
  return new Map(rows.map((r) => [r.bagId!, { awbs: r._count._all, pieces: r._sum.pieces ?? 0, weight: D(r._sum.actualWeight ?? 0) }]));
}

/** Manifest > Weight Bags: bag weight on the airport scale vs the manifest weight. */
export class WeightBagsService {
  async list(q: ListWeightBagsQuery, u: AuthUser) {
    const term = q.q?.toUpperCase();
    const hubIds = u.permissions.includes('*') || !u.hubIds.length ? undefined : u.hubIds;
    const ms = await prisma.manifest.findMany({
      where: {
        createdAt: q.from && q.to ? istRange(q.from, q.to) : undefined, hubId: hubIds ? { in: hubIds } : undefined,
        OR: term ? [{ manifestNo: { contains: term } }, { mawbNo: { contains: term } }, { runNo: { contains: term } }] : undefined,
      },
      include: { hub: { select: { code: true } }, vendor: { select: { code: true } }, bags: { select: { id: true, weight: true, scaleWeight: true } } },
      orderBy: { createdAt: 'desc' }, take: 300,
    });
    const totals = await bagTotals(ms.flatMap((m) => m.bags.map((b) => b.id)));
    return ms.map((m) => {
      const awbWt = m.bags.reduce((s, b) => s.add(totals.get(b.id)?.weight ?? 0), D(0));
      const bagWt = m.bags.reduce((s, b) => s.add(b.weight ?? 0), D(0));
      const weighed = m.bags.filter((b) => b.scaleWeight !== null);
      const scale = weighed.reduce((s, b) => s.add(b.scaleWeight!), D(0));
      return {
        id: m.id, manifestNo: m.manifestNo, runNo: m.runNo, mawbNo: m.mawbNo, hub: m.hub.code, vendor: m.vendor.code, status: m.status, createdAt: m.createdAt,
        totalBags: m.bags.length, weighedBags: weighed.length, awbWeight: awbWt.toNumber(), manifestWeight: bagWt.toNumber(), scaleWeight: weighed.length ? scale.toNumber() : null,
        difference: weighed.length ? scale.sub(bagWt).toDecimalPlaces(3).toNumber() : null,
      };
    });
  }

  async bags(id: string) {
    const m = await prisma.manifest.findUnique({
      where: { id },
      select: { id: true, manifestNo: true, mawbNo: true, runNo: true, bags: { orderBy: { bagNo: 'asc' }, select: { id: true, bagNo: true, destination: true, weight: true, scaleWeight: true, scaleAt: true } } },
    });
    if (!m) throw new NotFoundError('Manifest not found');
    const totals = await bagTotals(m.bags.map((b) => b.id));
    return {
      id: m.id, manifestNo: m.manifestNo, mawbNo: m.mawbNo, runNo: m.runNo,
      bags: m.bags.map((b) => {
        const t = totals.get(b.id);
        return { id: b.id, bagNo: b.bagNo, destination: b.destination, awbs: t?.awbs ?? 0, pieces: t?.pieces ?? 0, awbWeight: (t?.weight ?? D(0)).toNumber(), weight: b.weight, scaleWeight: b.scaleWeight, scaleAt: b.scaleAt };
      }),
    };
  }

  async save(id: string, b: BagWeightsBody, u: AuthUser) {
    const bags = await prisma.bag.findMany({ where: { manifestId: id }, select: { id: true } });
    const own = new Set(bags.map((x) => x.id));
    if (b.bags.some((x) => !own.has(x.id))) throw new BadRequestError('A bag is not on this manifest');
    const now = new Date();
    await prisma.$transaction(b.bags.map((x) => prisma.bag.update({ where: { id: x.id }, data: { scaleWeight: x.scaleWeight, scaleAt: x.scaleWeight === null ? null : now } })));
    await audit(prisma, u.id, 'manifest', id, 'bag_scale_weights', b);
    return this.bags(id);
  }
}

export const weightBagsService = new WeightBagsService();

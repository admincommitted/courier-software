import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { D, money } from '../../../utils/money';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { hasPermission } from '../../auth/permissions';
import { customerSection } from '../../masters/party-settings';
import { istRange } from '../../reports/aggregate';
import type { ListSpotRatesQuery, QuoteBody, SpotRateBody } from './spot-rates.validation';

/** Freight per kg x chargeable weight, FSC on freight, other charges, GST on the lot. */
export function spotTotals(chg: number, q: { freightPerKg: number; fscPercent: number; gstPercent: number; otherCharges: number }) {
  const freight = money(D(q.freightPerKg).mul(chg));
  const fsc = money(freight.mul(q.fscPercent).div(100));
  const sub = freight.add(fsc).add(q.otherCharges);
  const gst = money(sub.mul(q.gstPercent).div(100));
  return { freight, fsc, subTotal: money(sub), gst, total: money(sub.add(gst)) };
}

/** AWB Entries > Spot Rate Requests: a customer asks for a one-off price, staff quote it, the customer accepts. */
export class SpotRateService {
  private async divisor(serviceId?: string) {
    if (!serviceId) return 5000;
    const s = await prisma.service.findUnique({ where: { id: serviceId }, select: { volumetricDivisor: true, active: true } });
    if (!s || !s.active) throw new BadRequestError('Service not found or inactive');
    return s.volumetricDivisor;
  }

  async create(b: SpotRateBody, u: AuthUser) {
    const c = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { active: true } });
    if (!c?.active) throw new BadRequestError('Customer not found or inactive');
    const div = await this.divisor(b.serviceId);
    const vol = b.dimensions.reduce((s, d) => s + (d.length * d.breadth * d.height * d.count) / div, 0);
    const chg = Math.max(b.actualWeight, Math.round(vol * 1000) / 1000);
    const r = await prisma.$transaction(async (tx) => {
      const requestNo = await nextNumber(tx, 'SR', 6);
      return tx.spotRateRequest.create({
        data: { ...b, requestNo, volumetricWeight: Math.round(vol * 1000) / 1000, chargeableWeight: chg, dimensions: toJson(b.dimensions), createdById: u.id },
      });
    });
    await audit(prisma, u.id, 'spot_rate', r.id, 'create', { requestNo: r.requestNo });
    return r;
  }

  /** Portal: only when spot rates are open for the customer. */
  async assertPortalOpen(customerId: string) {
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { settings: true } });
    if (!customerSection(c?.settings, 'portal').allowSpotRate) throw new ForbiddenError('Spot rate requests are not open for your account. Please contact us.');
  }

  async get(id: string, u?: AuthUser) {
    const r = await prisma.spotRateRequest.findUnique({ where: { id } });
    if (!r || (u?.customerId && r.customerId !== u.customerId)) throw new NotFoundError('Spot rate request not found');
    return r;
  }

  /** The purchase (vendor) price is shown only to staff with vendor rights. */
  view<T extends { purchaseTotal: unknown }>(r: T, u: AuthUser) {
    return hasPermission(u.permissions, 'awb.vendor:view') && !u.customerId ? r : { ...r, purchaseTotal: undefined };
  }

  async quote(id: string, b: QuoteBody, u: AuthUser) {
    const r = await this.get(id);
    if (!['REQUESTED', 'QUOTED', 'REJECTED'].includes(r.status)) throw new BadRequestError(`Request is ${r.status.toLowerCase()}; it cannot be quoted again`);
    const t = spotTotals(Number(r.chargeableWeight), b);
    const out = await prisma.spotRateRequest.update({
      where: { id },
      data: {
        freightPerKg: b.freightPerKg, fscPercent: b.fscPercent, gstPercent: b.gstPercent, otherCharges: b.otherCharges, purchaseTotal: b.purchaseTotal ?? null,
        quotedTotal: t.total, validTill: b.validTill ? new Date(`${b.validTill}T23:59:59.999+05:30`) : null, quoteNote: b.quoteNote ?? null,
        status: 'QUOTED', quotedById: u.id, quotedAt: new Date(), decidedAt: null,
      },
    });
    await audit(prisma, u.id, 'spot_rate', id, 'quote', { ...b, total: t.total });
    return out;
  }

  async decide(id: string, accept: boolean, u: AuthUser) {
    const r = await this.get(id, u);
    if (r.status !== 'QUOTED') throw new BadRequestError('Only a quoted request can be accepted or rejected');
    if (accept && r.validTill && r.validTill < new Date()) throw new BadRequestError('This quote has expired');
    const out = await prisma.spotRateRequest.update({ where: { id }, data: { status: accept ? 'ACCEPTED' : 'REJECTED', decidedAt: new Date() } });
    await audit(prisma, u.id, 'spot_rate', id, accept ? 'accept' : 'reject');
    return out;
  }

  async cancel(id: string, u: AuthUser) {
    const r = await this.get(id, u);
    if (r.status === 'USED') throw new BadRequestError('Already used on an AWB');
    const out = await prisma.spotRateRequest.update({ where: { id }, data: { status: 'CANCELLED' } });
    await audit(prisma, u.id, 'spot_rate', id, 'cancel');
    return out;
  }

  async list(q: ListSpotRatesQuery, u: AuthUser) {
    const rows = await prisma.spotRateRequest.findMany({
      where: {
        customerId: u.customerId ?? q.customerId, status: q.status || undefined,
        requestNo: q.requestNo ? { contains: q.requestNo.trim().toUpperCase() } : undefined,
        createdAt: q.from && q.to ? istRange(q.from, q.to) : undefined,
      },
      orderBy: { createdAt: 'desc' }, take: 500,
    });
    const [custs, services, ships] = await Promise.all([
      prisma.customer.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.customerId))] } }, select: { id: true, code: true, name: true } }),
      prisma.service.findMany({ where: { id: { in: rows.map((r) => r.serviceId).filter((x): x is string => !!x) } }, select: { id: true, code: true } }),
      prisma.shipment.findMany({ where: { id: { in: rows.map((r) => r.shipmentId).filter((x): x is string => !!x) } }, select: { id: true, awbNo: true } }),
    ]);
    const customer = new Map(custs.map((c) => [c.id, c]));
    const serviceCode = new Map(services.map((s) => [s.id, s.code]));
    const awbNo = new Map(ships.map((s) => [s.id, s.awbNo]));
    return rows.map((r) => this.view({
      ...r,
      customer: customer.get(r.customerId),
      serviceCode: r.serviceId ? (serviceCode.get(r.serviceId) ?? null) : null,
      awbNo: r.shipmentId ? (awbNo.get(r.shipmentId) ?? null) : null,
    }, u));
  }
}

export const spotRateService = new SpotRateService();

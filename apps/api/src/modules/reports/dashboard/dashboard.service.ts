import { D, Decimal, money } from '../../../utils/money';
import { Prisma, prisma } from '../../../lib/prisma';
import { invoiceOutstanding } from '../../accounts/accounts.service';
import { ageing } from '../../accounts/ledger';
import { costOf } from '../../accounts/vendor-cost/vendor-cost.service';
import type { AuthUser } from '../../auth/auth.types';
import { hasPermission } from '../../auth/permissions';
import { shipmentsService } from '../../shipments/shipments.service';
import { istDay, istMonth, istRange } from '../aggregate';
import { OPEN_STATUSES as OPEN } from '../reports.service';
import type { DashboardQuery as Q } from './dashboard.validation';

const STUCK_DAYS = 5;
const TOP = 8;
const DAY_MS = 86_400_000;

const addDays = (ymdStr: string, n: number) => new Date(Date.parse(`${ymdStr}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const spanDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
/** The period of the same length just before this one, for "vs previous" figures. */
export const previousPeriod = (from: string, to: string) => {
  const n = spanDays(from, to);
  return { from: addDays(from, -n), to: addDays(from, -1) };
};
const pct = (now: Decimal | number, before: Decimal | number) => {
  const b = D(before);
  return b.eq(0) ? null : D(now).sub(b).div(b).mul(100).toDecimalPlaces(1);
};

interface Row { key: string; label: string; awbs: number; weight: Decimal; sale: Decimal }
function topRows(map: Map<string, Row>, by: 'sale' | 'awbs') {
  const all = [...map.values()].sort((a, b) => (by === 'sale' ? b.sale.cmp(a.sale) : 0) || b.awbs - a.awbs || a.label.localeCompare(b.label));
  const rows = all.slice(0, TOP);
  const rest = all.slice(TOP);
  if (rest.length) rows.push(rest.reduce((t, r) => ({ ...t, awbs: t.awbs + r.awbs, weight: t.weight.add(r.weight), sale: t.sale.add(r.sale) }), { key: 'OTHERS', label: `Others (${rest.length})`, awbs: 0, weight: D(0), sale: D(0) }));
  return rows.map((r) => ({ ...r, weight: r.weight.toDecimalPlaces(3), sale: money(r.sale) }));
}

const OPEN_TICKETS = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'];

export class DashboardService {
  private scope(u: AuthUser, q: Q): Prisma.ShipmentWhereInput {
    return {
      AND: [
        shipmentsService.hubScope(u),
        u.customerId ? { customerId: u.customerId } : {},
        { hubId: q.hubId, serviceId: q.serviceId, customerId: q.customerId },
      ],
    };
  }

  /**
   * Totals of the previous period, summed in the database (same figures as adding up every AWB).
   * Profit = sale - cost, where cost is the vendor cost, else the contract purchase amount (see costOf);
   * AWBs with neither are left out of profit.
   */
  private async previousTotals(where: Prisma.ShipmentWhereInput, withProfit: boolean) {
    const [all, byVendorCost, byPurchase] = await Promise.all([
      prisma.shipment.aggregate({ where, _count: true, _sum: { chargeableWeight: true, taxableAmount: true } }),
      withProfit ? prisma.shipment.aggregate({ where: { AND: [where, { vendorCost: { not: null } }] }, _sum: { taxableAmount: true, vendorCost: true } }) : null,
      withProfit ? prisma.shipment.aggregate({ where: { AND: [where, { vendorCost: null, purchaseAmount: { not: null } }] }, _sum: { taxableAmount: true, purchaseAmount: true } }) : null,
    ]);
    const profit =
      byVendorCost && byPurchase
        ? money(
            D(byVendorCost._sum.taxableAmount ?? 0).sub(D(byVendorCost._sum.vendorCost ?? 0))
              .add(D(byPurchase._sum.taxableAmount ?? 0).sub(D(byPurchase._sum.purchaseAmount ?? 0))),
          )
        : D(0);
    return { awbs: all._count, weight: D(all._sum.chargeableWeight ?? 0), sale: D(all._sum.taxableAmount ?? 0), profit };
  }

  async summary(q: Q, u: AuthUser) {
    const can = (p: string) => hasPermission(u.permissions, p);
    const showMoney = can('reports:view');
    const showCost = can('reports:profitability');
    const showVendor = can('awb.vendor:view');
    const scope = this.scope(u, q);
    const now = new Date();
    const today = istDay(now);
    const prev = previousPeriod(q.from, q.to);
    const byMonth = spanDays(q.from, q.to) > 62;

    const sel = {
      bookingDate: true, status: true, docType: true, paymentMode: true, destCountry: true, pieces: true, chargeableWeight: true,
      taxableAmount: true, purchaseAmount: true, vendorCost: true, deliveredAt: true, expectedDeliveryAt: true, invoiceId: true,
      customer: { select: { id: true, code: true, name: true } },
      service: { select: { id: true, code: true, name: true, vendor: { select: { id: true, code: true, name: true } } } },
      hub: { select: { id: true, code: true, name: true } },
    } satisfies Prisma.ShipmentSelect;

    const [list, prevTotals, pipeline, todayCounts, exceptions, recent] = await Promise.all([
      prisma.shipment.findMany({ where: { AND: [scope, { bookingDate: istRange(q.from, q.to) }] }, select: sel }),
      this.previousTotals({ AND: [scope, { bookingDate: istRange(prev.from, prev.to), status: { not: 'CANCELLED' } }] }, showCost),
      prisma.shipment.groupBy({ by: ['status'], where: { AND: [scope, { status: { in: [...OPEN] } }] }, _count: true }),
      this.today(scope, today),
      this.exceptions(u, q, scope, now, { showMoney, showCost }),
      prisma.shipment.findMany({
        where: scope, orderBy: { bookingDate: 'desc' }, take: 8,
        select: { id: true, awbNo: true, bookingDate: true, status: true, destCity: true, destCountry: true, chargeableWeight: true, customer: { select: { name: true } }, service: { select: { code: true } } },
      }),
    ]);

    const live = list.filter((s) => s.status !== 'CANCELLED');
    const sum = <T,>(xs: T[], f: (x: T) => Prisma.Decimal | number | null | undefined) => xs.reduce((t, x) => t.add(D(f(x) ?? 0)), D(0));
    const profitOf = (xs: { taxableAmount: Prisma.Decimal; purchaseAmount: Prisma.Decimal | null; vendorCost: Prisma.Decimal | null }[]) => {
      const costed = xs.filter((s) => costOf(s) !== null);
      return { profit: money(sum(costed, (s) => D(s.taxableAmount).sub(costOf(s)!))), costedSale: sum(costed, (s) => s.taxableAmount), noCost: xs.length - costed.length };
    };

    // ---- KPIs, with the previous period of the same length
    const weight = sum(live, (s) => s.chargeableWeight);
    const sale = money(sum(live, (s) => s.taxableAmount));
    const pWeight = prevTotals.weight;
    const pSale = money(prevTotals.sale);
    const delivered = live.filter((s) => s.deliveredAt);
    const withTat = delivered.filter((s) => s.expectedDeliveryAt);
    const onTime = withTat.filter((s) => s.deliveredAt! <= s.expectedDeliveryAt!);
    const transit = delivered.map((s) => (s.deliveredAt!.getTime() - s.bookingDate.getTime()) / DAY_MS).filter((d) => d >= 0);
    const kpis: Record<string, unknown> = {
      awbs: live.length, awbsPrev: prevTotals.awbs, awbsChange: pct(live.length, prevTotals.awbs),
      pieces: live.reduce((t, s) => t + s.pieces, 0),
      weight: weight.toDecimalPlaces(3), weightPrev: pWeight.toDecimalPlaces(3), weightChange: pct(weight, pWeight),
      avgWeight: live.length ? weight.div(live.length).toDecimalPlaces(2) : D(0),
      cancelled: list.length - live.length,
      rto: live.filter((s) => s.status === 'RTO').length,
      delivered: delivered.length,
      deliveredPct: live.length ? D(delivered.length).div(live.length).mul(100).toDecimalPlaces(1) : D(0),
      onTimePct: withTat.length ? D(onTime.length).div(withTat.length).mul(100).toDecimalPlaces(1) : null,
      avgTransitDays: transit.length ? D(transit.reduce((a, b) => a + b, 0) / transit.length).toDecimalPlaces(1) : null,
      customers: new Set(live.map((s) => s.customer.id)).size,
      intl: live.filter((s) => s.destCountry !== 'IN').length,
    };
    if (showMoney) {
      Object.assign(kpis, {
        sale, salePrev: pSale, saleChange: pct(sale, pSale),
        perKg: weight.gt(0) ? money(sale.div(weight)) : D(0),
        perAwb: live.length ? money(sale.div(live.length)) : D(0),
      });
    }
    if (showCost) {
      const p = profitOf(live);
      const pProfit = prevTotals.profit;
      Object.assign(kpis, {
        profit: p.profit, profitPrev: pProfit, profitChange: pct(p.profit, pProfit),
        marginPct: p.costedSale.gt(0) ? p.profit.div(p.costedSale).mul(100).toDecimalPlaces(1) : D(0),
        noCost: p.noCost,
      });
    }

    // ---- Trend: one point per day (or per month for long periods), gaps filled with zero
    const points = new Map<string, { key: string; awbs: number; weight: Decimal; sale: Decimal; profit: Decimal; delivered: number }>();
    if (byMonth) for (let m = q.from.slice(0, 7); m <= q.to.slice(0, 7); m = istMonth(new Date(Date.parse(`${m}-15T00:00:00Z`) + 31 * DAY_MS))) points.set(m, { key: m, awbs: 0, weight: D(0), sale: D(0), profit: D(0), delivered: 0 });
    else for (let d = q.from; d <= q.to; d = addDays(d, 1)) points.set(d, { key: d, awbs: 0, weight: D(0), sale: D(0), profit: D(0), delivered: 0 });
    for (const s of live) {
      const k = byMonth ? istMonth(s.bookingDate) : istDay(s.bookingDate);
      const p = points.get(k);
      if (!p) continue;
      p.awbs += 1;
      p.weight = p.weight.add(s.chargeableWeight);
      p.sale = p.sale.add(s.taxableAmount);
      const c = costOf(s);
      if (c) p.profit = p.profit.add(D(s.taxableAmount).sub(c));
      if (s.deliveredAt) p.delivered += 1;
    }
    const trend = {
      unit: byMonth ? 'month' : 'day',
      points: [...points.values()].map((p) => ({
        key: p.key, awbs: p.awbs, delivered: p.delivered, weight: p.weight.toDecimalPlaces(3),
        ...(showMoney ? { sale: money(p.sale) } : {}), ...(showCost ? { profit: money(p.profit) } : {}),
      })),
    };

    // ---- Breakdowns
    const group = (key: (s: (typeof live)[number]) => [string, string]) => {
      const m = new Map<string, Row>();
      for (const s of live) {
        const [k, label] = key(s);
        const r = m.get(k) ?? { key: k, label, awbs: 0, weight: D(0), sale: D(0) };
        r.awbs += 1;
        r.weight = r.weight.add(s.chargeableWeight);
        r.sale = r.sale.add(s.taxableAmount);
        m.set(k, r);
      }
      const rows = topRows(m, showMoney ? 'sale' : 'awbs');
      return showMoney ? rows : rows.map(({ sale: _s, ...r }) => r);
    };
    const breakdowns: Record<string, unknown> = {
      customers: group((s) => [s.customer.id, s.customer.name]),
      services: group((s) => [s.service.id, `${s.service.code} · ${s.service.name}`]),
      destinations: group((s) => [s.destCountry, s.destCountry]),
      hubs: group((s) => (s.hub ? [s.hub.id, `${s.hub.code} · ${s.hub.name}`] : ['-', 'No hub'])),
      docType: group((s) => [s.docType, s.docType === 'DOX' ? 'Documents' : 'Non-documents']),
      paymentMode: group((s) => [s.paymentMode, s.paymentMode]),
      ...(showVendor ? { vendors: group((s) => [s.service.vendor.id, s.service.vendor.name]) } : {}),
    };

    const pipelineCounts = Object.fromEntries(OPEN.map((st) => [st, 0])) as Record<string, number>;
    for (const p of pipeline) pipelineCounts[p.status] = p._count;
    // An AWB on office hold keeps its own status; the hold step counts every held AWB.
    pipelineCounts.ON_HOLD = exceptions.find((x) => x.key === 'onHold')?.count ?? pipelineCounts.ON_HOLD;

    return {
      from: q.from, to: q.to, previous: prev, asOf: now, showMoney, showCost,
      kpis, today: todayCounts, trend, pipeline: pipelineCounts, breakdowns, exceptions,
      receivables: can('accounts:view') && !u.customerId ? await this.receivables(q, now) : null,
      recent,
    };
  }

  private async today(scope: Prisma.ShipmentWhereInput, today: string) {
    const r = istRange(today, today);
    const [booked, inScanned, delivered, manifested] = await Promise.all([
      prisma.shipment.count({ where: { AND: [scope, { bookingDate: r, status: { not: 'CANCELLED' } }] } }),
      prisma.shipment.count({ where: { AND: [scope, { inScannedAt: r }] } }),
      prisma.shipment.count({ where: { AND: [scope, { deliveredAt: r }] } }),
      prisma.shipment.count({ where: { AND: [scope, { status: 'MANIFESTED', updatedAt: r }] } }),
    ]);
    return { date: today, booked, inScanned, delivered, manifested };
  }

  /** Things that need someone to act, each with a link to the list behind it. */
  private async exceptions(u: AuthUser, q: Q, scope: Prisma.ShipmentWhereInput, now: Date, f: { showMoney: boolean; showCost: boolean }) {
    const can = (p: string) => hasPermission(u.permissions, p);
    const stuckBefore = new Date(now.getTime() - STUCK_DAYS * DAY_MS);
    const open = { status: { in: [...OPEN] } };
    const count = (w: Prisma.ShipmentWhereInput) => prisma.shipment.count({ where: { AND: [scope, w] } });
    const today = istDay(now);
    const pickupWhere: Prisma.PickupRequestWhereInput = {
      pickupDate: { lte: istRange(today, today).lte }, status: { in: ['PENDING', 'ASSIGNED'] },
      ...(q.hubId ? { hubId: q.hubId } : u.hubIds.length && !u.permissions.includes('*') ? { hubId: { in: u.hubIds } } : {}),
      ...(u.customerId ? { customerId: u.customerId } : {}),
    };
    const ticketWhere = { status: { in: OPEN_TICKETS }, ...(u.customerId ? { customerId: u.customerId } : {}) };
    const [onHold, stuck, tatBreached, noTracking, unbilled, uncosted, pickups, tickets, overdueTickets] = await Promise.all([
      count({ OR: [{ onHold: true }, { status: 'ON_HOLD' }] }),
      count({ ...open, bookingDate: { lt: stuckBefore } }),
      count({ ...open, expectedDeliveryAt: { lt: now } }),
      count({ status: { in: ['MANIFESTED', 'IN_TRANSIT'] }, forwardingNo: null }),
      f.showMoney && !u.customerId
        ? prisma.shipment.aggregate({ where: { AND: [scope, { invoiceId: null, paymentMode: 'CREDIT', status: { not: 'CANCELLED' } }] }, _count: true, _sum: { taxableAmount: true } })
        : null,
      f.showCost ? count({ status: { notIn: ['CANCELLED', 'BOOKED'] }, vendorCost: null, purchaseAmount: null, bookingDate: istRange(q.from, q.to) }) : null,
      can('pickup:view') ? prisma.pickupRequest.count({ where: pickupWhere }) : null,
      can('crm:view') ? prisma.ticket.count({ where: ticketWhere }) : null,
      can('crm:view') ? prisma.ticket.count({ where: { ...ticketWhere, dueAt: { lt: now } } }) : null,
    ]);
    const items: { key: string; label: string; count: number; amount?: Decimal; href: string; level: 'high' | 'medium' | 'low' }[] = [
      { key: 'tatBreached', label: 'Past expected delivery (TAT)', count: tatBreached, href: '/reports/pending', level: 'high' },
      { key: 'stuck', label: `Open for more than ${STUCK_DAYS} days`, count: stuck, href: '/reports/pending', level: 'high' },
      { key: 'onHold', label: 'On hold', count: onHold, href: '/shipments?onHold=true', level: 'medium' },
      { key: 'noTracking', label: 'Manifested without forwarding no.', count: noTracking, href: '/shipments?status=MANIFESTED', level: 'medium' },
    ];
    if (pickups !== null) items.push({ key: 'pickups', label: 'Pickups due (pending / assigned)', count: pickups, href: '/pickups', level: 'medium' });
    if (overdueTickets !== null) items.push({ key: 'ticketsOverdue', label: 'Tickets past SLA', count: overdueTickets, href: '/tickets', level: 'high' });
    if (tickets !== null) items.push({ key: 'tickets', label: 'Open tickets', count: tickets, href: '/tickets', level: 'low' });
    if (unbilled) items.push({ key: 'unbilled', label: 'Not invoiced yet (credit)', count: unbilled._count, amount: money(D(unbilled._sum.taxableAmount ?? 0)), href: '/invoices', level: 'low' });
    if (uncosted !== null) items.push({ key: 'uncosted', label: 'No purchase cost (this period)', count: uncosted, href: '/purchase/vendor-costs', level: 'low' });
    return items;
  }

  private async receivables(q: Q, now: Date) {
    const range = istRange(q.from, q.to);
    const [open, received, invoiced] = await Promise.all([
      invoiceOutstanding(prisma, {}),
      prisma.receipt.aggregate({ where: { status: 'ACTIVE', receiptDate: range }, _sum: { amount: true, tdsAmount: true }, _count: true }),
      prisma.invoice.aggregate({ where: { status: 'FINAL', invoiceDate: range }, _sum: { total: true }, _count: true }),
    ]);
    const due = open.filter((o) => o.outstanding.gt(0));
    const byCustomer = new Map<string, Decimal>();
    for (const o of due) byCustomer.set(o.customerId, (byCustomer.get(o.customerId) ?? D(0)).add(o.outstanding));
    const topIds = [...byCustomer.entries()].sort((a, b) => b[1].cmp(a[1])).slice(0, 5);
    const names = new Map((await prisma.customer.findMany({ where: { id: { in: topIds.map(([id]) => id) } }, select: { id: true, code: true, name: true } })).map((c) => [c.id, c]));
    return {
      outstanding: money(due.reduce((t, o) => t.add(o.outstanding), D(0))),
      openInvoices: due.length,
      ageing: ageing(due.map((o) => ({ date: o.invoiceDate, outstanding: o.outstanding })), now),
      topDebtors: topIds.map(([id, amount]) => ({ id, code: names.get(id)?.code ?? '', name: names.get(id)?.name ?? '', amount: money(amount) })),
      collected: money(D(received._sum.amount ?? 0).add(D(received._sum.tdsAmount ?? 0))),
      receipts: received._count,
      invoiced: money(D(invoiced._sum.total ?? 0)),
      invoices: invoiced._count,
    };
  }
}

export const dashboardService = new DashboardService();

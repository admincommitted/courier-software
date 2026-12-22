import { D, money } from '../../utils/money';
import { Prisma, prisma } from '../../lib/prisma';
import { accountsService } from '../accounts/accounts.service';
import { costOf } from '../accounts/vendor-cost/vendor-cost.service';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { shipmentsService } from '../shipments/shipments.service';
import { ageDays, istDay, istMonth, istRange, misRows } from './aggregate';
import type { MisQuery, PendingQuery, RegisterQuery, SalesQuery } from './reports.validation';

/** Statuses still with us: not delivered, returned or cancelled. */
export const OPEN_STATUSES = ['BOOKED', 'PICKED_UP', 'IN_SCANNED', 'BAGGED', 'MANIFESTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'ON_HOLD'] as const;
export const REGISTER_PREVIEW = 500;
export const REGISTER_CSV_MAX = 50_000;

const canSeeCost = (u: AuthUser) => hasPermission(u.permissions, 'reports:profitability');

type MoneyTotals = { taxableAmount: Prisma.Decimal; cgst: Prisma.Decimal; sgst: Prisma.Decimal; igst: Prisma.Decimal; total: Prisma.Decimal };
const sumMoney = (list: MoneyTotals[]) => {
  const t = { taxableAmount: D(0), cgst: D(0), sgst: D(0), igst: D(0), total: D(0) };
  for (const r of list) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] = t[k].add(r[k]);
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, money(v)])) as typeof t;
};

export class ReportsService {
  private shipmentWhere(u: AuthUser, q: { from: string; to: string; customerId?: string; serviceId?: string; hubId?: string }): Prisma.ShipmentWhereInput {
    return {
      AND: [shipmentsService.hubScope(u), { bookingDate: istRange(q.from, q.to), customerId: q.customerId, serviceId: q.serviceId, hubId: q.hubId }],
    };
  }

  /** Bookings, weight, sale and (with permission) cost and profit, grouped one way. */
  async mis(q: MisQuery, u: AuthUser) {
    const where: Prisma.ShipmentWhereInput = {
      AND: [
        this.shipmentWhere(u, q),
        q.groupBy === 'status' ? {} : { status: { not: 'CANCELLED' } },
        q.invoiced ? { invoiceId: q.invoiced === 'true' ? { not: null } : null } : {},
      ],
    };
    const list = await prisma.shipment.findMany({
      where,
      select: {
        bookingDate: true, status: true, destCountry: true, pieces: true, actualWeight: true, chargeableWeight: true, taxableAmount: true, purchaseAmount: true, vendorCost: true,
        customer: { select: { id: true, code: true, name: true } },
        service: { select: { id: true, code: true, name: true, vendor: { select: { id: true, code: true, name: true } } } },
        hub: { select: { id: true, code: true, name: true } },
      },
    });
    const keyOf = (s: (typeof list)[number]): [string, string] => {
      switch (q.groupBy) {
        case 'day': { const d = istDay(s.bookingDate); return [d, d]; }
        case 'month': { const m = istMonth(s.bookingDate); return [m, m]; }
        case 'customer': return [s.customer.id, `${s.customer.code} · ${s.customer.name}`];
        case 'service': return [s.service.id, `${s.service.code} · ${s.service.name}`];
        case 'vendor': return [s.service.vendor.id, `${s.service.vendor.code} · ${s.service.vendor.name}`];
        case 'destination': return [s.destCountry, s.destCountry];
        case 'hub': return s.hub ? [s.hub.id, `${s.hub.code} · ${s.hub.name}`] : ['-', 'No hub'];
        case 'status': return [s.status, s.status];
      }
    };
    const { rows, total } = misRows(
      list.map((s) => {
        const [key, label] = keyOf(s);
        return { key, label, pieces: s.pieces, actualWeight: s.actualWeight, chargeableWeight: s.chargeableWeight, sale: s.taxableAmount, purchase: costOf(s) };
      }),
      q.groupBy === 'day' || q.groupBy === 'month',
    );
    const cost = canSeeCost(u);
    const strip = <T extends { purchase: unknown; profit: unknown; marginPct: unknown; noCost: unknown }>(r: T) => {
      if (cost) return r;
      const { purchase: _p, profit: _pr, marginPct: _m, noCost: _n, ...rest } = r;
      return rest;
    };
    return { from: q.from, to: q.to, groupBy: q.groupBy, showCost: cost, rows: rows.map(strip), total: strip(total) };
  }

  /** One line per AWB for the period: the booking register. */
  async awbRegister(q: RegisterQuery, u: AuthUser, take: number) {
    const where: Prisma.ShipmentWhereInput = { AND: [this.shipmentWhere(u, q), q.status ? { status: { in: q.status.split(',') } } : {}] };
    const cost = canSeeCost(u);
    const [total, list] = await Promise.all([
      prisma.shipment.count({ where }),
      prisma.shipment.findMany({
        where,
        orderBy: [{ bookingDate: 'asc' }, { awbNo: 'asc' }],
        take,
        select: {
          id: true, awbNo: true, bookingDate: true, status: true, referenceNo: true, consignee: true, destCountry: true, destCity: true, pieces: true,
          actualWeight: true, chargeableWeight: true, freight: true, fuelSurcharge: true, otherCharges: true, discount: true, nonTaxableAmount: true, taxableAmount: true, purchaseAmount: cost, vendorCost: cost,
          forwardingNo: true, paymentMode: true, deliveredAt: true,
          customer: { select: { code: true, name: true } },
          service: { select: { code: true, name: true, vendor: cost ? { select: { code: true } } : false } },
          hub: { select: { code: true } },
          invoice: { select: { invoiceNo: true } },
        },
      }),
    ]);
    const rows = list.map(({ consignee, ...s }) => ({ ...s, consigneeName: (consignee as { name?: string } | null)?.name ?? '' }));
    return { from: q.from, to: q.to, total, truncated: total > rows.length, showCost: cost, rows };
  }

  /** Invoices and credit/debit notes for GST and sales review. */
  async sales(q: SalesQuery) {
    const range = istRange(q.from, q.to);
    const [invoices, notes] = await Promise.all([
      prisma.invoice.findMany({
        where: { status: 'FINAL', invoiceDate: range, customerId: q.customerId },
        orderBy: [{ invoiceDate: 'asc' }, { invoiceNo: 'asc' }],
        select: {
          id: true, invoiceNo: true, invoiceDate: true, taxableAmount: true, gstRate: true, cgst: true, sgst: true, igst: true, total: true,
          customer: { select: { code: true, name: true, gstin: true, state: true } }, company: { select: { code: true } }, _count: { select: { shipments: true } },
        },
      }),
      prisma.customerNote.findMany({
        where: { status: 'ACTIVE', noteDate: range, customerId: q.customerId },
        orderBy: [{ noteDate: 'asc' }, { noteNo: 'asc' }],
        select: {
          id: true, noteNo: true, kind: true, noteDate: true, reason: true, taxableAmount: true, cgst: true, sgst: true, igst: true, total: true,
          customer: { select: { code: true, name: true, gstin: true, state: true } }, invoice: { select: { invoiceNo: true } },
        },
      }),
    ]);
    const inv = sumMoney(invoices);
    const cn = sumMoney(notes.filter((n) => n.kind === 'CREDIT'));
    const dn = sumMoney(notes.filter((n) => n.kind === 'DEBIT'));
    const net = Object.fromEntries((Object.keys(inv) as (keyof typeof inv)[]).map((k) => [k, money(inv[k].add(dn[k]).sub(cn[k]))])) as typeof inv;
    return { from: q.from, to: q.to, invoices, notes, totals: { invoices: inv, creditNotes: cn, debitNotes: dn, net } };
  }

  /** AWBs still open, with how many days since booking. */
  async pending(q: PendingQuery, u: AuthUser) {
    const now = new Date();
    const cutoff = new Date(`${istDay(new Date(now.getTime() - q.minDays * 86_400_000))}T23:59:59.999+05:30`);
    const list = await prisma.shipment.findMany({
      where: { AND: [shipmentsService.hubScope(u), { status: { in: [...OPEN_STATUSES] }, hubId: q.hubId, bookingDate: { lte: cutoff } }] },
      orderBy: { bookingDate: 'asc' },
      take: 2000,
      select: {
        id: true, awbNo: true, bookingDate: true, status: true, destCountry: true, destCity: true, forwardingNo: true, pieces: true, chargeableWeight: true,
        customer: { select: { code: true, name: true } }, service: { select: { code: true } }, hub: { select: { code: true } },
        events: { orderBy: { eventAt: 'desc' }, take: 1, select: { description: true, eventAt: true } },
      },
    });
    const rows = list.map(({ events, ...s }) => ({ ...s, ageDays: ageDays(s.bookingDate, now), lastEvent: events[0] ?? null }));
    const byStatus: Record<string, number> = {};
    const byAge = { '0-2': 0, '3-5': 0, '6-10': 0, '10+': 0 };
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      byAge[r.ageDays <= 2 ? '0-2' : r.ageDays <= 5 ? '3-5' : r.ageDays <= 10 ? '6-10' : '10+'] += 1;
    }
    return { asOf: now, total: rows.length, byStatus, byAge, rows };
  }

  outstanding() {
    return accountsService.outstanding();
  }
}

export const reportsService = new ReportsService();

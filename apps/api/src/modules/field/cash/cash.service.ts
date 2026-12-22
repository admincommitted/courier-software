import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { auditDelete } from '../../../utils/audit';
import { D, Decimal, money } from '../../../utils/money';
import { yymmdd } from '../../../utils/scope';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { istDay, istRange } from '../../reports/aggregate';
import { walletCharge } from '../../wallet/ledger';
import type { CashEntryBody, CashReportQuery, HandoverBody, ReceiveBody } from './cash.validation';

const sum = (rows: { amount: Decimal }[]) => money(rows.reduce((s, r) => s.add(r.amount), D(0)));
const toPayAmount = (taxable: Decimal, nonTaxable: Decimal = D(0)) => walletCharge(taxable, nonTaxable);
/** India time hh:mm of a moment. */
const istClock = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16);

/** Today (India time) as yyyy-mm-dd: the default day of the field screens. */
export const todayIst = () => istDay(new Date());

/**
 * Cash the field staff take at the door (to-pay deliveries, cash pickups),
 * their hand-over to the office, and the day's report for both sides.
 */
export class FieldCashService {
  async addEntry(user: AuthUser, b: CashEntryBody) {
    const existing = await prisma.fieldCash.findUnique({ where: { clientRef: b.clientRef } });
    if (existing) {
      if (existing.userId !== user.id) throw new BadRequestError('Duplicate entry reference');
      return existing; // re-sent from the phone's offline queue
    }
    let awbNo = b.awbNo?.trim().toUpperCase() || null;
    if (b.drsItemId) {
      const [item, dup] = await Promise.all([
        prisma.drsItem.findFirst({ where: { id: b.drsItemId, drs: { deliveryBoyId: user.id } }, select: { shipment: { select: { awbNo: true } } } }),
        prisma.fieldCash.findFirst({ where: { drsItemId: b.drsItemId }, select: { id: true } }),
      ]);
      if (!item) throw new NotFoundError('Delivery not found on your run sheet');
      awbNo = item.shipment.awbNo;
      if (dup) throw new BadRequestError(`Cash for AWB ${awbNo} is already entered`);
    }
    if (b.pickupId) {
      const p = await prisma.pickupRequest.findFirst({ where: { id: b.pickupId, pickupSheet: { assignedToId: user.id } }, select: { id: true } });
      if (!p) throw new NotFoundError('Pickup not found on your pickup sheet');
    }
    return prisma.fieldCash.create({
      data: { clientRef: b.clientRef, userId: user.id, kind: b.kind, mode: b.mode, amount: money(b.amount), awbNo, pickupId: b.pickupId ?? null, drsItemId: b.drsItemId ?? null, note: b.note?.trim() || null },
    });
  }

  /** A wrong entry can be removed until it has been handed over. */
  async removeEntry(user: AuthUser, id: string) {
    const e = await prisma.fieldCash.findFirst({ where: { OR: [{ id }, { clientRef: id }], userId: user.id } });
    if (!e) throw new NotFoundError('Entry not found');
    if (e.handoverId) throw new BadRequestError('Already handed over to the office');
    await prisma.fieldCash.delete({ where: { id: e.id } });
    await auditDelete(prisma, user.id, 'field_cash', e.id, e);
    return { ok: true };
  }

  /** Everything one person did on one India-time day, plus the cash still with them. */
  async day(userId: string, date: string) {
    const range = istRange(date, date);
    const [picked, failedPickups, deliveries, entries, handovers, inHand] = await Promise.all([
      prisma.pickupRequest.findMany({ where: { pickupSheet: { assignedToId: userId }, status: 'PICKED', pickedAt: range }, select: { id: true, pickupNo: true, pieces: true, customer: { select: { name: true } } } }),
      prisma.pickupRequest.findMany({ where: { pickupSheet: { assignedToId: userId }, status: 'FAILED', updatedAt: range }, select: { id: true, pickupNo: true, statusReason: true, customer: { select: { name: true } } } }),
      prisma.drsItem.findMany({ where: { drs: { deliveryBoyId: userId }, result: { not: 'PENDING' }, resultAt: range }, select: { id: true, result: true, reason: true, podPath: true, shipment: { select: { awbNo: true, consignee: true, paymentMode: true, taxableAmount: true, nonTaxableAmount: true } } } }),
      prisma.fieldCash.findMany({ where: { userId, createdAt: range }, orderBy: { createdAt: 'asc' } }),
      prisma.cashHandover.findMany({ where: { userId, createdAt: range }, orderBy: { createdAt: 'asc' } }),
      // Cash not yet handed over, any day: summed in the database instead of loading every row.
      prisma.fieldCash.aggregate({ where: { userId, mode: 'CASH', handoverId: null }, _sum: { amount: true } }),
    ]);
    const cashTaken = new Set(entries.filter((e) => e.drsItemId).map((e) => e.drsItemId));
    const toPayDelivered = deliveries.filter((d) => d.result === 'DELIVERED' && d.shipment.paymentMode === 'TOPAY');
    const delivered = deliveries.filter((d) => d.result === 'DELIVERED');
    const cash = entries.filter((e) => e.mode === 'CASH');
    const upi = entries.filter((e) => e.mode === 'UPI');
    return {
      date,
      summary: {
        pickupsDone: picked.length,
        pickupPieces: picked.reduce((s, p) => s + p.pieces, 0),
        pickupsFailed: failedPickups.length,
        delivered: delivered.length,
        undelivered: deliveries.length - delivered.length,
        podMissing: delivered.filter((d) => !d.podPath).length,
        cash: sum(cash),
        upi: sum(upi),
        collected: sum(entries),
        handedOver: sum(handovers),
        inHand: money(inHand._sum.amount ?? 0),
        toPayDelivered: toPayDelivered.length,
        toPayMissingCash: toPayDelivered.filter((d) => !cashTaken.has(d.id)).length,
      },
      pickups: [
        ...picked.map((p) => ({ id: p.id, pickupNo: p.pickupNo, customer: p.customer.name, status: 'PICKED', pieces: p.pieces, reason: null as string | null })),
        ...failedPickups.map((p) => ({ id: p.id, pickupNo: p.pickupNo, customer: p.customer.name, status: 'FAILED', pieces: 0, reason: p.statusReason })),
      ],
      deliveries: deliveries.map((d) => ({
        id: d.id,
        awbNo: d.shipment.awbNo,
        consignee: (d.shipment.consignee as { name?: string } | null)?.name ?? '',
        result: d.result,
        reason: d.reason,
        hasPod: !!d.podPath,
        toPay: d.shipment.paymentMode === 'TOPAY' ? toPayAmount(d.shipment.taxableAmount, d.shipment.nonTaxableAmount) : null,
        cashEntered: cashTaken.has(d.id),
      })),
      entries: entries.map((e) => ({ id: e.id, clientRef: e.clientRef, kind: e.kind, mode: e.mode, amount: e.amount, awbNo: e.awbNo, note: e.note, createdAt: e.createdAt, handedOver: !!e.handoverId })),
      handovers: handovers.map((h) => ({ id: h.id, handoverNo: h.handoverNo, amount: h.amount, status: h.status, receivedAmt: h.receivedAmt, createdAt: h.createdAt, receivedAt: h.receivedAt, remarks: h.remarks })),
    };
  }

  /** Bundles all cash not yet handed over (any day) into one hand-over the office then counts. */
  async handover(user: AuthUser, b: HandoverBody) {
    return prisma.$transaction(async (tx) => {
      const open = await tx.fieldCash.findMany({ where: { userId: user.id, mode: 'CASH', handoverId: null }, select: { id: true, amount: true } });
      if (!open.length) throw new BadRequestError('No cash in hand to hand over');
      const handoverNo = await nextNumber(tx, `CH${yymmdd()}`, 3);
      const h = await tx.cashHandover.create({ data: { handoverNo, userId: user.id, amount: sum(open), remarks: b.remarks?.trim() || null } });
      const moved = await tx.fieldCash.updateMany({ where: { id: { in: open.map((o) => o.id) }, handoverId: null }, data: { handoverId: h.id } });
      if (moved.count !== open.length) throw new BadRequestError('Cash entries changed; try again');
      return { ...h, entries: open.length };
    });
  }

  async receive(user: AuthUser, id: string, b: ReceiveBody) {
    const h = await prisma.cashHandover.findFirst({ where: { OR: [{ id }, { handoverNo: id.toUpperCase() }] } });
    if (!h) throw new NotFoundError('Hand-over not found');
    if (h.status !== 'PENDING') throw new BadRequestError(`Already marked ${h.status}`);
    if (h.userId === user.id) throw new BadRequestError('Someone else must confirm your own hand-over');
    const receivedAmt = money(b.receivedAmt);
    const status = receivedAmt.gte(h.amount) ? 'RECEIVED' : 'SHORT';
    if (status === 'SHORT' && !b.remarks?.trim()) throw new BadRequestError('Write a remark when the cash is short');
    return prisma.cashHandover.update({ where: { id: h.id }, data: { status, receivedAmt, receivedById: user.id, receivedAt: new Date(), remarks: b.remarks?.trim() || h.remarks } });
  }

  /** Office view: one row per field person for the days asked, and the hand-overs waiting to be counted. */
  async report(q: CashReportQuery) {
    const from = q.date ?? todayIst();
    const to = q.to ?? from;
    const range = istRange(from, to);
    const userFilter = q.userId ? { userId: q.userId } : {};
    const [entries, handovers, pending, picked, deliveries, inHand] = await Promise.all([
      prisma.fieldCash.findMany({ where: { ...userFilter, createdAt: range }, orderBy: { createdAt: 'asc' }, select: { userId: true, mode: true, amount: true, drsItemId: true } }),
      prisma.cashHandover.findMany({ where: { ...userFilter, createdAt: range }, orderBy: { createdAt: 'asc' } }),
      prisma.cashHandover.findMany({ where: { ...userFilter, status: 'PENDING' }, orderBy: { createdAt: 'asc' } }),
      prisma.pickupRequest.findMany({ where: { status: 'PICKED', pickedAt: range, pickupSheet: q.userId ? { assignedToId: q.userId } : { isNot: null } }, select: { pickupSheet: { select: { assignedToId: true } } } }),
      prisma.drsItem.findMany({ where: { result: { not: 'PENDING' }, resultAt: range, drs: q.userId ? { deliveryBoyId: q.userId } : {} }, select: { id: true, result: true, drs: { select: { deliveryBoyId: true } }, shipment: { select: { paymentMode: true } } } }),
      prisma.fieldCash.groupBy({ by: ['userId'], where: { ...userFilter, mode: 'CASH', handoverId: null }, _sum: { amount: true } }),
    ]);
    const cashed = new Set(entries.filter((e) => e.drsItemId).map((e) => e.drsItemId));
    type Row = { userId: string; pickups: number; delivered: number; undelivered: number; toPayMissingCash: number; cash: Decimal; upi: Decimal; handedOver: Decimal; received: Decimal; short: Decimal; inHand: Decimal };
    const rows = new Map<string, Row>();
    const row = (userId: string) => {
      let r = rows.get(userId);
      if (!r) rows.set(userId, (r = { userId, pickups: 0, delivered: 0, undelivered: 0, toPayMissingCash: 0, cash: D(0), upi: D(0), handedOver: D(0), received: D(0), short: D(0), inHand: D(0) }));
      return r;
    };
    for (const p of picked) if (p.pickupSheet) row(p.pickupSheet.assignedToId).pickups++;
    for (const d of deliveries) {
      const r = row(d.drs.deliveryBoyId);
      if (d.result === 'DELIVERED') {
        r.delivered++;
        if (d.shipment.paymentMode === 'TOPAY' && !cashed.has(d.id)) r.toPayMissingCash++;
      } else r.undelivered++;
    }
    for (const e of entries) {
      const r = row(e.userId);
      if (e.mode === 'CASH') r.cash = r.cash.add(e.amount);
      else r.upi = r.upi.add(e.amount);
    }
    for (const h of handovers) {
      const r = row(h.userId);
      r.handedOver = r.handedOver.add(h.amount);
      if (h.receivedAmt) {
        r.received = r.received.add(h.receivedAmt);
        if (h.status === 'SHORT') r.short = r.short.add(D(h.amount).sub(h.receivedAmt));
      }
    }
    for (const g of inHand) row(g.userId).inHand = D(g._sum.amount ?? 0);
    const ids = [...new Set([...rows.keys(), ...pending.map((p) => p.userId)])];
    const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true, role: { select: { name: true } } } }) : [];
    const who = new Map(users.map((u) => [u.id, u]));
    const out = [...rows.values()]
      .map((r) => ({ ...r, name: who.get(r.userId)?.name ?? '—', role: who.get(r.userId)?.role.name ?? '', cash: money(r.cash), upi: money(r.upi), handedOver: money(r.handedOver), received: money(r.received), short: money(r.short), inHand: money(r.inHand) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const total = (k: 'cash' | 'upi' | 'handedOver' | 'received' | 'short' | 'inHand') => money(out.reduce((s, r) => s.add(r[k]), D(0)));
    return {
      from,
      to,
      rows: out,
      totals: { pickups: out.reduce((s, r) => s + r.pickups, 0), delivered: out.reduce((s, r) => s + r.delivered, 0), cash: total('cash'), upi: total('upi'), handedOver: total('handedOver'), received: total('received'), short: total('short'), inHand: total('inHand') },
      pending: pending.map((h) => ({ id: h.id, handoverNo: h.handoverNo, userId: h.userId, name: who.get(h.userId)?.name ?? '—', amount: h.amount, createdAt: h.createdAt, remarks: h.remarks })),
      handovers: handovers.map((h) => ({ id: h.id, handoverNo: h.handoverNo, userId: h.userId, name: who.get(h.userId)?.name ?? '—', amount: h.amount, status: h.status, receivedAmt: h.receivedAmt, receivedAt: h.receivedAt, remarks: h.remarks, createdAt: h.createdAt })),
    };
  }

  /** Entries of one or more days, line by line, as CSV rows (header first). */
  async csvRows(q: CashReportQuery): Promise<unknown[][]> {
    const from = q.date ?? todayIst();
    const list = await prisma.fieldCash.findMany({
      where: { createdAt: istRange(from, q.to ?? from), ...(q.userId ? { userId: q.userId } : {}) },
      orderBy: { createdAt: 'asc' },
      include: { handover: { select: { handoverNo: true, status: true } } },
    });
    const userIds = [...new Set(list.map((e) => e.userId))];
    const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
    const who = new Map(users.map((u) => [u.id, u.name]));
    return [
      ['Date', 'Time', 'Staff', 'Type', 'Mode', 'Amount', 'AWB', 'Note', 'Handover No', 'Handover status'],
      ...list.map((e) => [
        istDay(e.createdAt), istClock(e.createdAt), who.get(e.userId) ?? '', e.kind, e.mode, e.amount.toFixed(2), e.awbNo ?? '', e.note ?? '',
        e.handover?.handoverNo ?? '', e.handover?.status ?? (e.mode === 'CASH' ? 'IN HAND' : 'UPI'),
      ]),
    ];
  }
}

export const fieldCashService = new FieldCashService();

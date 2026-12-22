import { prisma } from '../../lib/prisma';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { codDue } from '../drs/drs.service';
import { swOn } from '../notifications/switch-map';

/** Open work older than this is still shown; closed work only for today. */
const LOOKBACK_DAYS = 7;

/**
 * One call for the field app: the pickups and deliveries assigned to the
 * logged-in person. Always "mine", whatever else the role may see.
 */
export class FieldService {
  async work(user: AuthUser) {
    const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000);
    const canPickup = hasPermission(user.permissions, 'pickup:view');
    const canDeliver = hasPermission(user.permissions, 'drs:view');
    const [sheets, runs, inHand] = await Promise.all([
      canPickup
        ? prisma.pickupSheet.findMany({
            where: { assignedToId: user.id, closed: false, date: { gte: since } },
            orderBy: { date: 'asc' },
            include: {
              hub: { select: { code: true, name: true } },
              pickups: {
                orderBy: [{ priority: 'desc' }, { pickupNo: 'asc' }],
                select: {
                  id: true, pickupNo: true, status: true, statusReason: true, contactName: true, phone: true, address: true, pickupDate: true, timeSlot: true,
                  pieces: true, weight: true, remarks: true, priority: true, pickedAt: true, customer: { select: { code: true, name: true } },
                },
              },
            },
          })
        : [],
      canDeliver
        ? prisma.drs.findMany({
            where: { deliveryBoyId: user.id, status: 'OUT', date: { gte: since } },
            orderBy: { date: 'asc' },
            include: {
              hub: { select: { code: true, name: true } },
              items: {
                orderBy: { shipment: { awbNo: 'asc' } },
                select: {
                  id: true, result: true, receiverName: true, relation: true, reason: true, podPath: true, resultAt: true, otp: true,
                  shipment: { select: { id: true, awbNo: true, consignee: true, pieces: true, actualWeight: true, paymentMode: true, taxableAmount: true, contents: true, customer: { select: { settings: true } } } },
                },
              },
            },
          })
        : [],
      prisma.fieldCash.aggregate({ where: { userId: user.id, mode: 'CASH', handoverId: null }, _sum: { amount: true } }),
    ]);
    const pickups = sheets.flatMap((s) => s.pickups);
    const items = runs.flatMap((r) => r.items);
    const [cash, cod] = await Promise.all([
      items.length ? prisma.fieldCash.findMany({ where: { drsItemId: { in: items.map((i) => i.id) } }, select: { drsItemId: true, amount: true, mode: true } }) : [],
      codDue(prisma, items.map((i) => i.shipment.id)),
    ]);
    const cashBy = new Map(cash.map((c) => [c.drsItemId, { amount: c.amount, mode: c.mode }]));
    return {
      user: { name: user.name, role: user.role },
      canPickup,
      canDeliver,
      canUploadPod: hasPermission(user.permissions, 'drs:pod_upload'),
      summary: {
        pickupsOpen: pickups.filter((p) => p.status === 'ASSIGNED').length,
        pickupsDone: pickups.filter((p) => p.status === 'PICKED').length,
        pickupsFailed: pickups.filter((p) => p.status === 'FAILED').length,
        deliveriesOpen: items.filter((i) => i.result === 'PENDING').length,
        delivered: items.filter((i) => i.result === 'DELIVERED').length,
        undelivered: items.filter((i) => i.result === 'UNDELIVERED').length,
        podMissing: items.filter((i) => i.result === 'DELIVERED' && !i.podPath).length,
        cashInHand: inHand._sum.amount ?? 0,
      },
      sheets: sheets.map((s) => ({ id: s.id, sheetNo: s.sheetNo, date: s.date, hub: s.hub, pickups: s.pickups })),
      runs: runs.map((r) => ({
        id: r.id, drsNo: r.drsNo, date: r.date, vehicleNo: r.vehicleNo, hub: r.hub,
        items: r.items.map(({ otp, shipment: { customer, id: sid, ...shipment }, ...i }) => ({
          ...i, shipment, otpRequired: !!otp && swOn(customer.settings, 'verify_delivery_otp'), codDue: cod.get(sid) ?? null, hasPod: !!i.podPath, podPath: undefined, cash: cashBy.get(i.id) ?? null,
        })),
      })),
    };
  }
}

export const fieldService = new FieldService();

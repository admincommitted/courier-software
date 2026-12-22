import { BadRequestError, ForbiddenError, NotFoundError } from '../../core/http';
import { Prisma, prisma, toJson } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEnd, istStart } from '../../utils/dates';
import { assertHub, onlyOwn, yymmdd } from '../../utils/scope';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import type { ListPickupsQuery, PickupBody, PickupResultBody, PickupSheetBody, PickupUpdateBody, SheetRowBody } from './pickups.validation';

const dayRange = (d: Date) => ({ gte: istStart(d), lte: istEnd(d) });

/** With a dimension grid, PCS and weight come from it unless typed. */
const fromBoxes = (b: { boxes?: { weight: number; count: number }[]; pieces?: number; weight?: number }) =>
  b.boxes?.length ? { pieces: b.boxes.reduce((n, x) => n + x.count, 0), weight: b.weight ?? Math.round(b.boxes.reduce((t, x) => t + x.weight * x.count, 0) * 1000) / 1000 } : {};

/** Fields the pickup list / text search looks in. */
const SEARCH_FIELDS = ['pickupNo', 'tokenNo', 'poNumber', 'estimateNo', 'commitId', 'contactName', 'phone'] as const;

export class PickupsService {
  async create(b: PickupBody, user: AuthUser) {
    assertHub(user, b.hubId);
    if (user.customerId && user.customerId !== b.customerId) throw new ForbiddenError('Forbidden');
    const customer = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { active: true } });
    if (!customer?.active) throw new BadRequestError('Customer not found or inactive');
    return prisma.$transaction(async (tx) => {
      const pickupNo = await nextNumber(tx, `PU${yymmdd()}`, 4);
      return tx.pickupRequest.create({ data: { ...b, ...fromBoxes(b), address: toJson(b.address), boxes: toJson(b.boxes), pickupNo, createdById: user.id } });
    });
  }

  list(q: ListPickupsQuery, user: AuthUser) {
    const where: Prisma.PickupRequestWhereInput = {
      status: q.status,
      hubId: q.hubId,
      customerId: user.customerId ?? q.customerId,
      pickupDate: q.date ? dayRange(q.date) : q.from || q.to ? { gte: q.from ? istStart(q.from) : undefined, lte: q.to ? istEnd(q.to) : undefined } : undefined,
      priority: q.priority ? q.priority === 'true' : undefined,
      OR: q.q ? SEARCH_FIELDS.map((f) => ({ [f]: { contains: q.q } })) : undefined,
    };
    if (onlyOwn(user, 'pickup:create')) where.pickupSheet = { assignedToId: user.id };
    else if (!user.permissions.includes('*') && user.hubIds.length) where.hubId = { in: q.hubId ? [q.hubId].filter((h) => user.hubIds.includes(h)) : user.hubIds };
    return prisma.pickupRequest.findMany({
      where,
      orderBy: [{ pickupDate: 'desc' }, { priority: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: { customer: { select: { code: true, name: true } }, hub: { select: { code: true } }, pickupSheet: { select: { sheetNo: true, assignedTo: { select: { name: true } } } } },
    });
  }

  async get(id: string, user: AuthUser) {
    const p = await prisma.pickupRequest.findFirst({
      where: { OR: [{ id }, { pickupNo: id.toUpperCase() }] },
      include: { customer: true, hub: true, pickupSheet: { include: { assignedTo: { select: { id: true, name: true } } } }, shipments: { select: { id: true, awbNo: true, status: true } } },
    });
    if (!p) throw new NotFoundError('Pickup not found');
    if (user.customerId && p.customerId !== user.customerId) throw new NotFoundError('Pickup not found');
    if (onlyOwn(user, 'pickup:create') && p.pickupSheet?.assignedToId !== user.id) throw new NotFoundError('Pickup not found');
    return p;
  }

  /** Edit while it is not yet on a sheet (or after a failed attempt). */
  async update(id: string, b: PickupUpdateBody, user: AuthUser) {
    const p = await this.get(id, user);
    if (!['PENDING', 'FAILED'].includes(p.status)) throw new BadRequestError(`Pickup is ${p.status}; only pending or failed pickups can be edited`);
    if (b.hubId) assertHub(user, b.hubId);
    await prisma.pickupRequest.update({
      where: { id: p.id },
      data: { ...b, ...(b.boxes ? fromBoxes({ ...b, boxes: b.boxes }) : {}), address: toJson(b.address), boxes: toJson(b.boxes) },
    });
    await audit(prisma, user.id, 'pickup', p.id, 'update', b);
    return this.get(p.id, user);
  }

  async cancel(id: string, reason: string, user: AuthUser) {
    const p = await this.get(id, user);
    if (!['PENDING', 'ASSIGNED'].includes(p.status)) throw new BadRequestError(`Pickup is ${p.status}`);
    await prisma.pickupRequest.update({ where: { id: p.id }, data: { status: 'CANCELLED', statusReason: reason, pickupSheetId: null } });
    await audit(prisma, user.id, 'pickup', p.id, 'cancel', { reason });
    return this.get(p.id, user);
  }

  /** Field result: picked (optionally linking the AWBs collected) or failed with a reason. */
  async result(id: string, r: PickupResultBody, user: AuthUser) {
    const p = await this.get(id, user);
    if (p.status !== 'ASSIGNED') throw new BadRequestError(`Pickup is ${p.status}; only assigned pickups can be updated`);
    if (r.status === 'FAILED') {
      // Goes back to the pool so it can be put on another sheet.
      await prisma.pickupRequest.update({ where: { id: p.id }, data: { status: 'FAILED', statusReason: r.reason } });
    } else {
      const awbs = [...new Set(r.awbNos.map((a) => a.toUpperCase()))];
      const ships = awbs.length ? await prisma.shipment.findMany({ where: { awbNo: { in: awbs } }, select: { id: true, awbNo: true, customerId: true, status: true } }) : [];
      const found = new Set(ships.map((s) => s.awbNo));
      const missing = awbs.filter((a) => !found.has(a));
      if (missing.length) throw new BadRequestError(`AWB not found: ${missing.join(', ')}`);
      const wrong = ships.filter((s) => s.customerId !== p.customerId);
      if (wrong.length) throw new BadRequestError(`AWB of another customer: ${wrong.map((s) => s.awbNo).join(', ')}`);
      const now = new Date();
      const ids = ships.map((s) => s.id);
      const booked = ships.filter((s) => s.status === 'BOOKED').map((s) => s.id);
      const city = (p.address as { city?: string } | null)?.city;
      await prisma.$transaction(async (tx) => {
        await tx.pickupRequest.update({ where: { id: p.id }, data: { status: 'PICKED', pickedAt: now, pieces: r.pieces, weight: r.weight } });
        if (!ids.length) return;
        // Link every AWB to the pickup; booked ones become picked up; one "picked up" event each.
        await tx.shipment.updateMany({ where: { id: { in: ids } }, data: { pickupRequestId: p.id } });
        if (booked.length) await tx.shipment.updateMany({ where: { id: { in: booked } }, data: { status: 'PICKED_UP' } });
        await tx.trackingEvent.createMany({
          data: ids.map((shipmentId) => ({ shipmentId, code: 'PICKED_UP', description: `Picked up (${p.pickupNo})`, location: city, eventAt: now, source: 'SYSTEM', createdById: user.id })),
        });
      });
    }
    await audit(prisma, user.id, 'pickup', p.id, r.status.toLowerCase(), r);
    return this.get(p.id, user);
  }

  async createSheet(b: PickupSheetBody, user: AuthUser) {
    assertHub(user, b.hubId);
    const boy = await prisma.user.findUnique({ where: { id: b.assignedToId }, select: { active: true } });
    if (!boy?.active) throw new BadRequestError('Pickup person not found or disabled');
    return prisma.$transaction(async (tx) => {
      const pickups = await tx.pickupRequest.findMany({ where: { id: { in: b.pickupIds } }, select: { pickupNo: true, status: true, hubId: true } });
      if (pickups.length !== b.pickupIds.length) throw new BadRequestError('Some pickups were not found');
      const bad = pickups.filter((p) => !['PENDING', 'FAILED'].includes(p.status) || p.hubId !== b.hubId);
      if (bad.length) throw new BadRequestError(`Not available for this sheet: ${bad.map((p) => `${p.pickupNo} (${p.status})`).join(', ')}`);
      const sheetNo = await nextNumber(tx, `PS${yymmdd()}`, 3);
      const sheet = await tx.pickupSheet.create({
        data: {
          sheetNo, hubId: b.hubId, assignedToId: b.assignedToId, date: b.date, routeName: b.routeName, routeCode: b.routeCode, vehicleNo: b.vehicleNo,
          vehicleDetail: b.vehicleDetail, driverName: b.driverName, controllerId: b.controllerId, remarks: b.remarks, createdById: user.id,
        },
      });
      await tx.pickupRequest.updateMany({ where: { id: { in: b.pickupIds } }, data: { pickupSheetId: sheet.id, status: 'ASSIGNED', statusReason: null } });
      return sheet;
    });
  }

  sheets(user: AuthUser) {
    const where: Prisma.PickupSheetWhereInput = onlyOwn(user, 'pickup:create') ? { assignedToId: user.id } : {};
    return prisma.pickupSheet.findMany({
      where,
      orderBy: { date: 'desc' },
      take: 200,
      include: { hub: { select: { code: true } }, assignedTo: { select: { name: true } }, _count: { select: { pickups: true } } },
    });
  }

  async sheet(id: string, user: AuthUser) {
    const s = await prisma.pickupSheet.findFirst({
      where: { OR: [{ id }, { sheetNo: id.toUpperCase() }] },
      include: { hub: true, assignedTo: { select: { id: true, name: true, phone: true } }, pickups: { include: { customer: { select: { code: true, name: true } } }, orderBy: [{ priority: 'desc' }, { pickupNo: 'asc' }] } },
    });
    if (!s) throw new NotFoundError('Pickup sheet not found');
    if (onlyOwn(user, 'pickup:create') && s.assignedToId !== user.id) throw new NotFoundError('Pickup sheet not found');
    const controller = s.controllerId ? await prisma.user.findUnique({ where: { id: s.controllerId }, select: { id: true, name: true } }) : null;
    return { ...s, controller };
  }

  async sheetRow(id: string, pickupId: string, b: SheetRowBody, user: AuthUser) {
    const s = await this.sheet(id, user);
    if (s.closed) throw new BadRequestError('Pickup sheet is closed');
    if (!s.pickups.some((p) => p.id === pickupId)) throw new NotFoundError('Pickup is not on this sheet');
    await prisma.pickupRequest.update({ where: { id: pickupId }, data: b });
    await audit(prisma, user.id, 'pickup', pickupId, 'sheet_row', b);
    return this.sheet(s.id, user);
  }

  async closeSheet(id: string, user: AuthUser) {
    const s = await this.sheet(id, user);
    const open = s.pickups.filter((p) => p.status === 'ASSIGNED');
    if (open.length) throw new BadRequestError(`Enter a result for: ${open.map((p) => p.pickupNo).join(', ')}`);
    await prisma.pickupSheet.update({ where: { id: s.id }, data: { closed: true } });
    return this.sheet(s.id, user);
  }
}

export const pickupsService = new PickupsService();

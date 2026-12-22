import { randomInt } from 'node:crypto';
import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma, type DbClient } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { assertHub, onlyOwn, yymmdd } from '../../utils/scope';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { switchOn } from '../masters/party-settings';
import { swOn } from '../notifications/switch-map';
import { storageService } from '../storage/storage.service';
import type { DeliveryResultBody, DrsBody, ListDrsQuery } from './drs.validation';

/** Customer switches that need a delivery OTP when the AWB goes out. */
export const OTP_SWITCHES = ['verify_delivery_otp', 'customer_drs_otp_sms', 'send_customer_otp_whatsapp', 'send_customer_otp_email', 'send_consignee_otp_sms', 'send_consignee_otp_whatsapp', 'send_consignee_otp_email'];
export const otpOn = (settings: unknown) => OTP_SWITCHES.some((k) => swOn(settings, k));

/** Statuses from which a shipment can go out for delivery. */
const DELIVERABLE = ['IN_SCANNED', 'IN_TRANSIT', 'ON_HOLD', 'BOOKED', 'PICKED_UP'] as const;

/** COD amount to collect per AWB, for AWBs whose service or vendor has "Enable COD received check" on. */
export async function codDue(db: Pick<DbClient, 'shipment'>, shipmentIds: string[]): Promise<Map<string, number>> {
  if (!shipmentIds.length) return new Map();
  const rows = await db.shipment.findMany({
    where: { id: { in: shipmentIds }, codAmount: { gt: 0 } },
    select: { id: true, codAmount: true, service: { select: { settings: true, vendor: { select: { settings: true } } } } },
  });
  return new Map(rows.filter((r) => switchOn(r.service.settings, 'enable_cod_recived_ckeck') || switchOn(r.service.vendor.settings, 'enable_cod_recived_ckeck')).map((r) => [r.id, Number(r.codAmount)]));
}

export class DrsService {
  async create(b: DrsBody, user: AuthUser) {
    assertHub(user, b.hubId);
    const boy = await prisma.user.findUnique({ where: { id: b.deliveryBoyId }, select: { active: true } });
    if (!boy?.active) throw new BadRequestError('Delivery person not found or disabled');
    return prisma.$transaction(async (tx) => {
      const drsNo = await nextNumber(tx, `DRS${yymmdd()}`, 3);
      return tx.drs.create({ data: { ...b, drsNo, createdById: user.id } });
    });
  }

  list(q: ListDrsQuery, user: AuthUser) {
    const where: Prisma.DrsWhereInput = { status: q.status, hubId: q.hubId };
    if (onlyOwn(user, 'drs:create')) where.deliveryBoyId = user.id;
    return prisma.drs.findMany({
      where,
      orderBy: { date: 'desc' },
      take: 200,
      include: { hub: { select: { code: true } }, deliveryBoy: { select: { name: true } }, _count: { select: { items: true } } },
    });
  }

  async get(id: string, user: AuthUser) {
    const d = await prisma.drs.findFirst({
      where: { OR: [{ id }, { drsNo: id.toUpperCase() }] },
      include: {
        hub: true,
        deliveryBoy: { select: { id: true, name: true, phone: true } },
        items: {
          orderBy: { shipment: { awbNo: 'asc' } },
          // The OTP goes only to the customer / consignee, never to the screen.
          omit: { otp: true },
          include: { shipment: { select: { id: true, awbNo: true, consignee: true, pieces: true, actualWeight: true, paymentMode: true, taxableAmount: true, status: true } } },
        },
      },
    });
    if (!d) throw new NotFoundError('DRS not found');
    if (onlyOwn(user, 'drs:create') && d.deliveryBoyId !== user.id) throw new NotFoundError('DRS not found');
    const [withOtp, cod] = await Promise.all([
      prisma.drsItem.findMany({ where: { drsId: d.id, otp: { not: null } }, select: { id: true, shipment: { select: { customer: { select: { settings: true } } } } } }),
      codDue(prisma, d.items.map((i) => i.shipment.id)),
    ]);
    const needOtp = new Set(withOtp.filter((i) => swOn(i.shipment.customer.settings, 'verify_delivery_otp')).map((i) => i.id));
    return { ...d, items: d.items.map((i) => ({ ...i, otpRequired: needOtp.has(i.id), codDue: cod.get(i.shipment.id) ?? null })) };
  }

  async addAwb(id: string, awbNo: string, user: AuthUser) {
    const d = await this.get(id, user);
    if (d.status !== 'OPEN') throw new BadRequestError('AWBs can only be added while the DRS is open');
    const s = await prisma.shipment.findUnique({ where: { awbNo: awbNo.toUpperCase() }, select: { id: true, awbNo: true, status: true, onHold: true, holdReason: true } });
    if (!s) throw new NotFoundError(`AWB ${awbNo} not found`);
    if (!(DELIVERABLE as readonly string[]).includes(s.status)) throw new BadRequestError(`AWB ${s.awbNo} is ${s.status}`);
    if (s.onHold) throw new BadRequestError(`AWB ${s.awbNo} is on hold: ${s.holdReason ?? ''}`);
    const onOther = await prisma.drsItem.findFirst({ where: { shipmentId: s.id, result: 'PENDING', drs: { status: { not: 'CLOSED' } } }, select: { drs: { select: { drsNo: true } } } });
    if (onOther) throw new BadRequestError(`AWB ${s.awbNo} is already on ${onOther.drs.drsNo}`);
    await prisma.drsItem.create({ data: { drsId: d.id, shipmentId: s.id } });
    return this.get(d.id, user);
  }

  async removeAwb(id: string, awbNo: string, user: AuthUser) {
    const d = await this.get(id, user);
    if (d.status !== 'OPEN') throw new BadRequestError('DRS is no longer open');
    const item = d.items.find((i) => i.shipment.awbNo === awbNo.toUpperCase());
    if (!item) throw new NotFoundError('AWB is not on this DRS');
    await prisma.drsItem.delete({ where: { id: item.id } });
    return this.get(d.id, user);
  }

  /** Hand over to the delivery boy: every AWB becomes OUT_FOR_DELIVERY. */
  async dispatch(id: string, user: AuthUser) {
    const d = await this.get(id, user);
    if (d.status !== 'OPEN') throw new BadRequestError(`DRS is ${d.status}`);
    if (!d.items.length) throw new BadRequestError('DRS has no AWBs');
    const now = new Date();
    const shipmentIds = d.items.map((i) => i.shipmentId);
    const settings = new Map((await prisma.shipment.findMany({ where: { id: { in: shipmentIds } }, select: { id: true, customer: { select: { settings: true } } } })).map((s) => [s.id, s.customer.settings]));
    const location = d.hub.city ?? undefined;
    await prisma.$transaction(async (tx) => {
      await tx.drs.update({ where: { id: d.id }, data: { status: 'OUT' } });
      // Delivery OTP switches: a fresh 4-digit OTP per AWB, sent by the alerts with "out for delivery".
      for (const it of d.items) {
        if (otpOn(settings.get(it.shipmentId))) await tx.drsItem.update({ where: { id: it.id }, data: { otp: String(randomInt(1000, 10000)) } });
      }
      await tx.shipment.updateMany({ where: { id: { in: shipmentIds } }, data: { status: 'OUT_FOR_DELIVERY' } });
      await tx.trackingEvent.createMany({
        data: shipmentIds.map((shipmentId) => ({ shipmentId, code: 'OUT_FOR_DELIVERY', description: `Out for delivery (${d.drsNo})`, location, eventAt: now, source: 'SYSTEM', createdById: user.id })),
      });
    });
    return this.get(d.id, user);
  }

  async result(id: string, itemId: string, r: DeliveryResultBody, user: AuthUser) {
    const d = await this.get(id, user);
    if (d.status !== 'OUT') throw new BadRequestError('Results can be entered only after the DRS is dispatched');
    const item = d.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError('Item not on this DRS');
    if (item.result !== 'PENDING' && !hasPermission(user.permissions, 'drs:create')) throw new BadRequestError('Result already entered');
    if (r.result === 'DELIVERED') {
      const row = await prisma.drsItem.findUniqueOrThrow({ where: { id: item.id }, select: { otp: true, shipment: { select: { customer: { select: { settings: true } } } } } });
      // "Verify OTP for delivery": the receiver's OTP must match.
      if (row.otp && swOn(row.shipment.customer.settings, 'verify_delivery_otp') && r.otp !== row.otp) throw new BadRequestError(r.otp ? 'Wrong delivery OTP' : 'Enter the delivery OTP the receiver got');
      // Service / vendor switch "Enable COD received check": a COD AWB is delivered only with the COD collected.
      if (!r.codCollected) {
        const due = (await codDue(prisma, [item.shipment.id])).get(item.shipment.id);
        if (due) throw new BadRequestError(`Collect the COD amount ${due.toFixed(2)} and tick "COD received"`);
      }
    }
    const now = new Date();
    const location = d.hub.city ?? undefined;
    await prisma.$transaction(async (tx) => {
      if (r.result === 'DELIVERED') {
        await tx.drsItem.update({ where: { id: item.id }, data: { result: 'DELIVERED', receiverName: r.receiverName, relation: r.relation, reason: null, resultAt: now, updatedById: user.id } });
        await tx.shipment.update({
          where: { id: item.shipmentId },
          data: {
            status: 'DELIVERED',
            deliveredAt: now,
            receiverName: r.receiverName,
            events: { create: { code: 'DELIVERED', description: `Delivered to ${r.receiverName}${r.relation ? ` (${r.relation})` : ''}`, location, eventAt: now, source: 'SYSTEM', createdById: user.id } },
          },
        });
      } else {
        await tx.drsItem.update({ where: { id: item.id }, data: { result: 'UNDELIVERED', reason: r.reason, resultAt: now, updatedById: user.id } });
        await tx.shipment.update({
          where: { id: item.shipmentId },
          data: {
            status: 'ON_HOLD',
            events: { create: { code: 'ON_HOLD', description: `Delivery attempted: ${r.reason}`, location, eventAt: now, source: 'SYSTEM', createdById: user.id } },
          },
        });
      }
    });
    const { otp: _otp, ...logged } = r as typeof r & { otp?: string };
    await audit(prisma, user.id, 'drs', d.id, 'result', { awbNo: item.shipment.awbNo, ...logged });
    return this.get(d.id, user);
  }

  async uploadPod(id: string, itemId: string, file: Express.Multer.File | undefined, user: AuthUser) {
    const d = await this.get(id, user);
    const item = d.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError('Item not on this DRS');
    if (item.result !== 'DELIVERED') throw new BadRequestError('Mark the AWB delivered before uploading the POD');
    if (!file) throw new BadRequestError('Attach the POD file (field name "file")');
    const name = await storageService.save('pod', file.buffer);
    await prisma.$transaction([
      prisma.drsItem.update({ where: { id: item.id }, data: { podPath: name } }),
      prisma.shipment.update({ where: { id: item.shipmentId }, data: { podPath: name } }),
    ]);
    return this.get(d.id, user);
  }

  async close(id: string, user: AuthUser) {
    const d = await this.get(id, user);
    if (d.status !== 'OUT') throw new BadRequestError(`DRS is ${d.status}`);
    const pending = d.items.filter((i) => i.result === 'PENDING');
    if (pending.length) throw new BadRequestError(`Enter results for: ${pending.map((i) => i.shipment.awbNo).join(', ')}`);
    await prisma.drs.update({ where: { id: d.id }, data: { status: 'CLOSED' } });
    return this.get(d.id, user);
  }

  /** POD file of an AWB (by id or AWB no.); a portal user sees only their own customer's. */
  async podFile(idOrAwb: string, user: AuthUser) {
    const s = await prisma.shipment.findFirst({ where: { OR: [{ id: idOrAwb }, { awbNo: idOrAwb.toUpperCase() }] }, select: { awbNo: true, podPath: true, customerId: true } });
    if (!s?.podPath || (user.customerId && s.customerId !== user.customerId)) throw new NotFoundError('No POD for this AWB');
    const f = await storageService.read(s.podPath);
    return { ...f, name: `POD-${s.awbNo}` };
  }
}

export const drsService = new DrsService();

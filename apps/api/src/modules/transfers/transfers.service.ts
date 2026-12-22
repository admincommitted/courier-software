import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEnd, istStart } from '../../utils/dates';
import { assertHub, yymmdd } from '../../utils/scope';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import { FINAL_STATUSES } from '../shipments/status';
import type { CreateTransferBody, ListTransfersQuery } from './transfers.validation';

/** An AWB scanned by its AWB, forwarding or reference number. */
const byAnyNo = (no: string): Prisma.ShipmentWhereInput => ({ OR: [{ awbNo: no.toUpperCase() }, { forwardingNo: no }, { referenceNo: no }] });

/** Hub-to-hub movement of loose AWBs (e.g. branch -> gateway). Bagged AWBs travel on a vendor manifest instead. */
export class TransfersService {
  async create(b: CreateTransferBody, user: AuthUser) {
    assertHub(user, b.fromHubId);
    return prisma.$transaction(async (tx) => {
      const transferNo = await nextNumber(tx, `TM${yymmdd()}`, 3);
      return tx.transferManifest.create({ data: { ...b, transferNo, createdById: user.id } });
    });
  }

  private mine(user: AuthUser) {
    return user.permissions.includes('*') || user.hubIds.length === 0 ? undefined : { in: user.hubIds };
  }

  /** List with the ITD incoming columns: AWBs, PCS, weight, and what is still to be received. */
  async list(q: ListTransfersQuery, user: AuthUser) {
    const mine = this.mine(user);
    const and: Prisma.TransferManifestWhereInput[] = [
      q.incoming === 'true' ? { status: 'DISPATCHED', toHubId: mine } : { status: q.status, OR: mine ? [{ fromHubId: mine }, { toHubId: mine }] : undefined },
    ];
    if (q.fromHubId) and.push({ fromHubId: q.fromHubId });
    if (q.toHubId) and.push({ toHubId: q.toHubId });
    if (q.q) and.push({ OR: [{ transferNo: { contains: q.q.toUpperCase() } }, { vehicleNo: { contains: q.q } }, { driverName: { contains: q.q } }] });
    if (q.awbNo) and.push({ items: { some: { shipment: byAnyNo(q.awbNo) } } });
    if (q.from || q.to) and.push({ createdAt: { gte: q.from ? istStart(q.from) : undefined, lte: q.to ? istEnd(q.to) : undefined } });
    const rows = await prisma.transferManifest.findMany({
      where: { AND: and },
      orderBy: { createdAt: 'desc' },
      take: 300,
      include: {
        fromHub: { select: { code: true } }, toHub: { select: { code: true } }, _count: { select: { items: true } },
        items: { select: { receivedAt: true, shipment: { select: { pieces: true, actualWeight: true } } } },
      },
    });
    return rows.map(({ items, ...t }) => {
      const open = items.filter((i) => !i.receivedAt);
      return {
        ...t,
        awbCount: items.length,
        pieces: items.reduce((n, i) => n + i.shipment.pieces, 0),
        weight: Math.round(items.reduce((w, i) => w + Number(i.shipment.actualWeight), 0) * 1000) / 1000,
        awbRemaining: open.length,
        pcsRemaining: open.reduce((n, i) => n + i.shipment.pieces, 0),
      };
    });
  }

  /** ITD "Get all incoming AWB": every AWB on its way to my hubs and not received yet. */
  async incomingAwbs(user: AuthUser) {
    const items = await prisma.transferItem.findMany({
      where: { receivedAt: null, transfer: { status: 'DISPATCHED', toHubId: this.mine(user) } },
      include: {
        transfer: { select: { id: true, transferNo: true, dispatchedAt: true, vehicleNo: true, fromHub: { select: { code: true } }, toHub: { select: { code: true } } } },
        shipment: { select: { id: true, awbNo: true, forwardingNo: true, referenceNo: true, destCountry: true, destCity: true, pieces: true, actualWeight: true, status: true, customer: { select: { code: true } } } },
      },
      orderBy: [{ transfer: { dispatchedAt: 'asc' } }],
      take: 2000,
    });
    return items.map((i) => ({ ...i.shipment, transfer: i.transfer }));
  }

  /** Receive a scanned AWB on whichever incoming transfer it is on. */
  async receiveAny(no: string, user: AuthUser) {
    const item = await prisma.transferItem.findFirst({
      where: { receivedAt: null, transfer: { status: 'DISPATCHED', toHubId: this.mine(user) }, shipment: byAnyNo(no) },
      select: { transferId: true, shipment: { select: { awbNo: true } } },
    });
    if (!item) throw new NotFoundError(`${no} is not on any incoming transfer for your hub`);
    const t = await this.receive(item.transferId, item.shipment.awbNo, user);
    return { awbNo: item.shipment.awbNo, transferNo: t.transferNo, status: t.status, remaining: t.items.filter((i) => !i.receivedAt).length };
  }

  async get(id: string) {
    const t = await prisma.transferManifest.findFirst({
      where: { OR: [{ id }, { transferNo: id.toUpperCase() }] },
      include: {
        fromHub: true,
        toHub: true,
        items: { orderBy: { shipment: { awbNo: 'asc' } }, include: { shipment: { select: { id: true, awbNo: true, forwardingNo: true, referenceNo: true, destCountry: true, pieces: true, actualWeight: true, status: true } } } },
      },
    });
    if (!t) throw new NotFoundError('Transfer manifest not found');
    return t;
  }

  async add(id: string, awbNo: string, user: AuthUser) {
    const t = await this.get(id);
    assertHub(user, t.fromHubId);
    if (t.status !== 'OPEN') throw new BadRequestError(`Transfer is ${t.status}`);
    const s = await prisma.shipment.findUnique({ where: { awbNo: awbNo.toUpperCase() } });
    if (!s) throw new NotFoundError(`AWB ${awbNo} not found`);
    if (FINAL_STATUSES.includes(s.status)) throw new BadRequestError(`AWB ${s.awbNo} is ${s.status}`);
    if (s.bagId) throw new BadRequestError(`AWB ${s.awbNo} is in a bag; it moves with its manifest`);
    if (s.hubId && s.hubId !== t.fromHubId) throw new BadRequestError(`AWB ${s.awbNo} is at another hub`);
    const open = await prisma.transferItem.findFirst({ where: { shipmentId: s.id, receivedAt: null, transfer: { status: { not: 'RECEIVED' } } }, include: { transfer: true } });
    if (open) throw new BadRequestError(`AWB ${s.awbNo} is already on ${open.transfer.transferNo}`);
    await prisma.transferItem.create({ data: { transferId: t.id, shipmentId: s.id } });
    return this.get(t.id);
  }

  async remove(id: string, awbNo: string, user: AuthUser) {
    const t = await this.get(id);
    assertHub(user, t.fromHubId);
    if (t.status !== 'OPEN') throw new BadRequestError(`Transfer is ${t.status}`);
    const item = t.items.find((i) => i.shipment.awbNo === awbNo.toUpperCase());
    if (!item) throw new NotFoundError('AWB is not on this transfer');
    await prisma.transferItem.delete({ where: { id: item.id } });
    return this.get(t.id);
  }

  async dispatch(id: string, user: AuthUser) {
    const t = await this.get(id);
    assertHub(user, t.fromHubId);
    if (t.status !== 'OPEN') throw new BadRequestError(`Transfer is ${t.status}`);
    if (!t.items.length) throw new BadRequestError('Transfer has no AWBs');
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.transferManifest.update({ where: { id: t.id }, data: { status: 'DISPATCHED', dispatchedAt: now } });
      await tx.trackingEvent.createMany({
        data: t.items.map((i) => ({ shipmentId: i.shipmentId, code: 'IN_TRANSIT', description: `Dispatched from ${t.fromHub.name} to ${t.toHub.name} (${t.transferNo})`, location: t.fromHub.city ?? undefined, eventAt: now, source: 'SYSTEM' as const, createdById: user.id })),
      });
    });
    await audit(prisma, user.id, 'transfer', t.id, 'dispatch');
    return this.get(t.id);
  }

  /** Receiving hub scans each AWB. When all are in, the transfer closes itself. */
  async receive(id: string, awbNo: string, user: AuthUser) {
    const t = await this.get(id);
    assertHub(user, t.toHubId);
    if (t.status !== 'DISPATCHED') throw new BadRequestError(`Transfer is ${t.status}`);
    const no = awbNo.trim();
    const item = t.items.find((i) => i.shipment.awbNo === no.toUpperCase() || (!!no && (i.shipment.forwardingNo === no || i.shipment.referenceNo === no)));
    if (!item) throw new BadRequestError(`AWB ${awbNo} is not on this transfer (excess)`);
    if (item.receivedAt) throw new BadRequestError(`AWB ${item.shipment.awbNo} already received`);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.transferItem.update({ where: { id: item.id }, data: { receivedAt: now, receivedById: user.id } });
      const s = await tx.shipment.findUniqueOrThrow({ where: { id: item.shipmentId } });
      await tx.shipment.update({
        where: { id: s.id },
        data: {
          hubId: t.toHubId,
          inScannedAt: s.inScannedAt ?? now,
          status: FINAL_STATUSES.includes(s.status) ? undefined : 'IN_SCANNED',
          events: { create: { code: 'ARRIVED', description: `Received at ${t.toHub.name}`, location: t.toHub.city ?? undefined, eventAt: now, source: 'SYSTEM', createdById: user.id } },
        },
      });
      const left = await tx.transferItem.count({ where: { transferId: t.id, receivedAt: null } });
      if (left === 0) await tx.transferManifest.update({ where: { id: t.id }, data: { status: 'RECEIVED', receivedAt: now } });
    });
    return this.get(t.id);
  }

  /** Close with shortage: AWBs not scanned stay with the sending hub and are listed in remarks. */
  async closeShort(id: string, user: AuthUser) {
    const t = await this.get(id);
    assertHub(user, t.toHubId);
    if (t.status !== 'DISPATCHED') throw new BadRequestError(`Transfer is ${t.status}`);
    const short = t.items.filter((i) => !i.receivedAt).map((i) => i.shipment.awbNo);
    await prisma.transferManifest.update({
      where: { id: t.id },
      data: { status: 'RECEIVED', receivedAt: new Date(), remarks: [t.remarks, short.length ? `Short: ${short.join(', ')}` : null].filter(Boolean).join(' | ') },
    });
    await audit(prisma, user.id, 'transfer', t.id, 'close_short', { short });
    return this.get(t.id);
  }
}

export const transfersService = new TransfersService();

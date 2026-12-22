/**
 * ITD "Customer Incoming Transfer Manifest": a customer hands over many AWBs in one go.
 * The customer makes it on the portal (or staff make it for them); the hub then receives it by
 * scanning each AWB, which in-scans the shipment. Status: SUBMITTED -> PARTIAL -> RECEIVED (or CANCELLED).
 */
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { Prisma, prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { assertHub, yymmdd } from '../../../utils/scope';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { customerSection } from '../../masters/party-settings';
import { istRange } from '../../reports/aggregate';
import { shipmentsService } from '../../shipments/shipments.service';
import type { CreateCustomerManifestBody, ListCustomerManifestsQuery, ReceiveBody } from './customer-manifests.validation';

/** AWBs a customer may still hand over: their own, not yet received at a hub, not on another live manifest. */
const OPEN_STATUSES = ['BOOKED', 'PICKED_UP'] as const;
const itemShipment = { select: { id: true, awbNo: true, bookingDate: true, status: true, pieces: true, actualWeight: true, chargeableWeight: true, destCountry: true, destCity: true, consignee: true, inScannedAt: true, inScanWeight: true, service: { select: { code: true } } } } as const;

export class CustomerManifestService {
  available(customerId: string) {
    return prisma.shipment.findMany({
      where: { customerId, status: { in: [...OPEN_STATUSES] }, inScannedAt: null, customerManifestItems: { none: { manifest: { status: { not: 'CANCELLED' } } } } },
      orderBy: { bookingDate: 'desc' },
      take: 500,
      select: { id: true, awbNo: true, bookingDate: true, pieces: true, actualWeight: true, destCountry: true, consignee: true, referenceNo: true },
    });
  }

  async create(b: CreateCustomerManifestBody, u: AuthUser) {
    const customer = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { id: true, settings: true, originHubId: true } });
    if (!customer) throw new BadRequestError('Unknown customer');
    const hubId = b.hubId || customerSection(customer.settings, 'portal').pickupHubId || customer.originHubId || null;
    if (hubId && !(await prisma.hub.findUnique({ where: { id: hubId }, select: { id: true } }))) throw new BadRequestError('Unknown hub');
    const awbs = [...new Set(b.awbNos.map((a) => a.toUpperCase()))];
    const ok = await this.available(customer.id);
    const byAwb = new Map(ok.map((s) => [s.awbNo, s]));
    const bad = awbs.filter((a) => !byAwb.has(a));
    if (bad.length) throw new BadRequestError(`These AWBs can't go on a manifest (not yours, already received, or on another manifest): ${bad.slice(0, 20).join(', ')}`);
    const m = await prisma.$transaction(async (tx) => {
      const manifestNo = await nextNumber(tx, `CM${yymmdd()}`, 3);
      return tx.customerManifest.create({
        data: { manifestNo, customerId: customer.id, hubId, bags: b.bags, vehicleNo: b.vehicleNo ?? null, remarks: b.remarks ?? null, createdById: u.id, items: { create: awbs.map((a) => ({ shipmentId: byAwb.get(a)!.id })) } },
      });
    });
    await audit(prisma, u.id, 'customer_manifest', m.id, 'create', { awbs: awbs.length });
    return this.get(m.id);
  }

  async list(q: ListCustomerManifestsQuery, u: AuthUser, customerId?: string) {
    const mine = customerId || u.permissions.includes('*') || u.hubIds.length === 0 ? undefined : u.hubIds;
    const where: Prisma.CustomerManifestWhereInput = {
      customerId: customerId ?? (q.customerId || undefined),
      hubId: q.hubId || undefined,
      status: q.status,
      manifestNo: q.manifestNo ? { contains: q.manifestNo.toUpperCase() } : undefined,
      manifestDate: q.from || q.to ? istRange(q.from ?? '2000-01-01', q.to ?? '2999-12-31') : undefined,
      items: q.awbNo ? { some: { shipment: { awbNo: q.awbNo.toUpperCase() } } } : undefined,
      AND: mine ? [{ OR: [{ hubId: null }, { hubId: { in: mine } }] }] : undefined,
    };
    const rows = await prisma.customerManifest.findMany({
      where, orderBy: { manifestDate: 'desc' }, take: 300,
      include: { customer: { select: { code: true, name: true } }, hub: { select: { code: true } }, items: { select: { receivedAt: true, shipment: { select: { pieces: true, actualWeight: true } } } } },
    });
    return rows.map(({ items, ...m }) => ({
      ...m,
      awbs: items.length,
      parcels: items.reduce((t, i) => t + i.shipment.pieces, 0),
      weight: Math.round(items.reduce((t, i) => t + Number(i.shipment.actualWeight), 0) * 1000) / 1000,
      received: items.filter((i) => i.receivedAt).length,
    }));
  }

  /** Rows of the list CSV (header first). */
  async exportRows(q: ListCustomerManifestsQuery, u: AuthUser): Promise<unknown[][]> {
    const rows = await this.list(q, u);
    return [
      ['Manifest No.', 'Manifest Date', 'Customer Code', 'Customer Name', 'Hub', 'No of AWBs', 'No of Parcels', 'Weight', 'Received', 'Bags', 'Status', 'Created'],
      ...rows.map((m) => [m.manifestNo, m.manifestDate.toISOString().slice(0, 10), m.customer.code, m.customer.name, m.hub?.code ?? '', m.awbs, m.parcels, m.weight, m.received, m.bags, m.status, m.createdAt.toISOString()]),
    ];
  }

  async get(id: string, customerId?: string) {
    const m = await prisma.customerManifest.findFirst({
      where: { OR: [{ id }, { manifestNo: id.toUpperCase() }], customerId },
      include: { customer: { select: { id: true, code: true, name: true } }, hub: { select: { id: true, code: true, name: true } }, items: { include: { shipment: itemShipment }, orderBy: { shipment: { awbNo: 'asc' } } } },
    });
    if (!m) throw new NotFoundError('Manifest not found');
    return m;
  }

  /** Status from how many AWBs are received: none = SUBMITTED, all = RECEIVED, else PARTIAL. */
  private async settle(id: string) {
    const [total, got] = await Promise.all([
      prisma.customerManifestItem.count({ where: { manifestId: id } }),
      prisma.customerManifestItem.count({ where: { manifestId: id, receivedAt: { not: null } } }),
    ]);
    const status = got === 0 ? 'SUBMITTED' : got === total ? 'RECEIVED' : 'PARTIAL';
    await prisma.customerManifest.update({ where: { id }, data: { status, receivedAt: status === 'RECEIVED' ? new Date() : null } });
  }

  /** Scan one AWB of the manifest at the hub: in-scans it (with the weight, if given) and ticks it. */
  async receive(id: string, b: ReceiveBody, u: AuthUser) {
    const m = await this.get(id);
    if (m.hubId) assertHub(u, m.hubId);
    if (m.status === 'CANCELLED') throw new BadRequestError('This manifest is cancelled');
    const awb = b.awbNo.toUpperCase();
    const item = m.items.find((i) => i.shipment.awbNo === awb);
    if (!item) throw new BadRequestError(`${awb} is not on manifest ${m.manifestNo}`);
    if (item.receivedAt) throw new BadRequestError(`${awb} is already received`);
    if (!item.shipment.inScannedAt) await shipmentsService.inScan(item.shipment.id, b.weight, u);
    await prisma.customerManifestItem.update({ where: { id: item.id }, data: { receivedAt: new Date(), receivedById: u.id } });
    await this.settle(m.id);
    await audit(prisma, u.id, 'customer_manifest', m.id, 'receive', { awb });
    return this.get(m.id);
  }

  /** Receive every AWB not yet received (no weights: the booked weight stays). */
  async receiveAll(id: string, u: AuthUser) {
    const m = await this.get(id);
    if (m.hubId) assertHub(u, m.hubId);
    if (m.status === 'CANCELLED') throw new BadRequestError('This manifest is cancelled');
    // One by one: an AWB that fails to in-scan stops here, and the ones before it stay received.
    for (const i of m.items.filter((x) => !x.receivedAt)) {
      if (!i.shipment.inScannedAt) await shipmentsService.inScan(i.shipment.id, undefined, u);
      await prisma.customerManifestItem.update({ where: { id: i.id }, data: { receivedAt: new Date(), receivedById: u.id } });
    }
    await this.settle(m.id);
    await audit(prisma, u.id, 'customer_manifest', m.id, 'receive_all');
    return this.get(m.id);
  }

  async cancel(id: string, u: AuthUser, customerId?: string) {
    const m = await this.get(id, customerId);
    if (m.items.some((i) => i.receivedAt)) throw new BadRequestError('Some AWBs are already received; this manifest cannot be cancelled');
    if (m.status === 'CANCELLED') return m;
    await prisma.customerManifest.update({ where: { id: m.id }, data: { status: 'CANCELLED' } });
    await audit(prisma, u.id, 'customer_manifest', m.id, 'cancel');
    return this.get(m.id);
  }

  /** Portal: the customer may hand over manifests only when booking is open for them. */
  async assertPortalOpen(customerId: string) {
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { settings: true, active: true } });
    if (!c?.active || !customerSection(c.settings, 'portal').allowBooking) throw new ForbiddenError('Manifests are not open for your account. Please contact us.');
  }
}

export const customerManifestService = new CustomerManifestService();

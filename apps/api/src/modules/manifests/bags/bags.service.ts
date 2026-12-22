import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { D } from '../../../utils/money';
import { yymmdd } from '../../../utils/scope';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { hasPermission } from '../../auth/permissions';
import { switchOn } from '../../masters/party-settings';
import { parsePcNo } from '../split-awb';
import type { CreateBagBody, ListBagsQuery } from './bags.validation';

/** Shipment fields shown for each part of a split AWB (bag and manifest screens). */
export const PART_SHIP = { select: { id: true, awbNo: true, destCountry: true, destCity: true, status: true, serviceId: true, consignee: true, contents: true, currency: true, forwardingNo: true } } as const;

type Bag = Awaited<ReturnType<BagsService['bag']>>;

export class BagsService {
  list(q: ListBagsQuery) {
    return prisma.bag.findMany({ where: q, orderBy: { createdAt: 'desc' }, take: 200, include: { _count: { select: { shipments: true } }, hub: true } });
  }

  create(b: CreateBagBody) {
    return prisma.$transaction(async (tx) => {
      const bagNo = await nextNumber(tx, `BG${yymmdd()}`, 4);
      return tx.bag.create({ data: { bagNo, hubId: b.hubId, destination: b.destination, sortingCode: b.sortingCode } });
    });
  }

  /** A bag by id or bag no., with its AWBs and split-AWB parts. */
  async bag(id: string) {
    const bag = await prisma.bag.findFirst({
      where: { OR: [{ id }, { bagNo: id.toUpperCase() }] },
      include: {
        shipments: { select: { id: true, awbNo: true, destCountry: true, pieces: true, chargeableWeight: true, actualWeight: true, status: true } },
        parts: { orderBy: { pcNo: 'asc' }, include: { shipment: PART_SHIP } },
        manifest: true,
        hub: true,
      },
    });
    if (!bag) throw new NotFoundError('Bag not found');
    return bag;
  }

  /** Service switch "Do not allow manifest": its AWBs cannot be bagged / manifested. */
  private async noManifest(serviceId: string, awbNo: string) {
    const sv = await prisma.service.findUnique({ where: { id: serviceId }, select: { code: true, settings: true } });
    if (sv && switchOn(sv.settings, 'do_not_allow_to_create_manifest')) throw new BadRequestError(`AWB ${awbNo}: service ${sv.code} is not manifested`);
  }

  async addToBag(bagId: string, awbNo: string, user: AuthUser) {
    const bag = await this.bag(bagId);
    if (bag.status !== 'OPEN') throw new BadRequestError(`Bag ${bag.bagNo} is ${bag.status}`);
    const s = await prisma.shipment.findUnique({ where: { awbNo: awbNo.toUpperCase() }, include: { parts: { select: { pcNo: true }, orderBy: { partNo: 'asc' } } } });
    if (!s) return this.addPartToBag(bag, awbNo, user);
    if (s.parts.length) throw new BadRequestError(`AWB ${s.awbNo} is split into ${s.parts.length} parts. Scan the part no. (${s.parts[0].pcNo} ... ${s.parts[s.parts.length - 1].pcNo})`);
    if (s.status === 'CANCELLED') throw new BadRequestError(`AWB ${s.awbNo} is cancelled`);
    if (s.bagId) throw new BadRequestError(`AWB ${s.awbNo} is already in a bag`);
    if (s.onHold) throw new BadRequestError(`AWB ${s.awbNo} is on hold: ${s.holdReason ?? ''}`);
    if (!s.inScannedAt) throw new BadRequestError(`AWB ${s.awbNo} is not in-scanned yet`);
    await this.noManifest(s.serviceId, s.awbNo);
    await prisma.shipment.update({
      where: { id: s.id },
      data: {
        bagId: bag.id,
        status: 'BAGGED',
        events: { create: { code: 'BAGGED', description: `Bagged in ${bag.bagNo}`, eventAt: new Date(), source: 'SYSTEM', createdById: user.id } },
      },
    });
    return this.bag(bag.id);
  }

  /** Scan one part of a split AWB (its PC no., e.g. AWB-2) into a bag. */
  private async addPartToBag(bag: Bag, code: string, user: AuthUser) {
    const pc = parsePcNo(code);
    const part = pc ? await prisma.shipmentPart.findUnique({ where: { pcNo: `${pc.awbNo}-${pc.partNo}` }, include: { shipment: true } }) : null;
    if (!part) throw new NotFoundError(`AWB ${code} not found`);
    const s = part.shipment;
    if (['CANCELLED', 'DELIVERED', 'RTO'].includes(s.status)) throw new BadRequestError(`AWB ${s.awbNo} is ${s.status}`);
    if (part.bagId) throw new BadRequestError(`Part ${part.pcNo} is already in a bag`);
    if (s.onHold) throw new BadRequestError(`AWB ${s.awbNo} is on hold: ${s.holdReason ?? ''}`);
    if (!s.inScannedAt) throw new BadRequestError(`AWB ${s.awbNo} is not in-scanned yet`);
    await this.noManifest(s.serviceId, s.awbNo);
    const total = await prisma.shipmentPart.count({ where: { shipmentId: s.id } });
    await prisma.$transaction([
      prisma.shipmentPart.update({ where: { id: part.id }, data: { bagId: bag.id } }),
      prisma.shipment.update({
        where: { id: s.id },
        data: {
          status: s.status === 'IN_SCANNED' || s.status === 'BOOKED' ? 'BAGGED' : undefined,
          events: { create: { code: 'BAGGED', description: `Part ${part.pcNo} (${part.partNo} of ${total}) bagged in ${bag.bagNo}`, eventAt: new Date(), source: 'SYSTEM', createdById: user.id } },
        },
      }),
    ]);
    return this.bag(bag.id);
  }

  async removeFromBag(bagId: string, awbNo: string, user: AuthUser) {
    const bag = await this.bag(bagId);
    if (bag.status !== 'OPEN' && !hasPermission(user.permissions, 'manifest:unlock')) throw new ForbiddenError('Bag is closed');
    if (bag.manifest && bag.manifest.status !== 'OPEN') throw new BadRequestError('Bag is on a closed manifest');
    const part = bag.parts.find((p) => p.pcNo === awbNo.trim().toUpperCase().replace('/', '-'));
    if (part) {
      await prisma.shipmentPart.update({ where: { id: part.id }, data: { bagId: null } });
      const still = await prisma.shipmentPart.count({ where: { shipmentId: part.shipmentId, bagId: { not: null } } });
      if (!still && part.shipment.status === 'BAGGED') await prisma.shipment.update({ where: { id: part.shipmentId }, data: { status: 'IN_SCANNED' } });
      await audit(prisma, user.id, 'bag', bag.id, 'remove_awb', { awbNo: part.pcNo });
      return this.bag(bag.id);
    }
    const s = bag.shipments.find((x) => x.awbNo === awbNo.toUpperCase());
    if (!s) throw new NotFoundError(`AWB ${awbNo} is not in this bag`);
    await prisma.shipment.update({ where: { id: s.id }, data: { bagId: null, status: 'IN_SCANNED' } });
    await audit(prisma, user.id, 'bag', bag.id, 'remove_awb', { awbNo });
    return this.bag(bag.id);
  }

  async close(bagId: string, weight?: number) {
    const bag = await this.bag(bagId);
    if (bag.status !== 'OPEN') throw new BadRequestError(`Bag is ${bag.status}`);
    if (!bag.shipments.length && !bag.parts.length) throw new BadRequestError('Bag is empty');
    const total = weight ?? bag.parts.reduce((s, x) => s.add(x.weight), bag.shipments.reduce((s, x) => s.add(x.actualWeight), D(0))).toNumber();
    await prisma.bag.update({ where: { id: bag.id }, data: { status: 'CLOSED', weight: total } });
    return this.bag(bag.id);
  }
}

export const bagsService = new BagsService();

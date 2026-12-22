import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { D } from '../../../utils/money';
import type { AuthUser } from '../../auth/auth.types';
import type { SplitBody, UpdatePartBody } from './split.validation';

/** Parts that are already in a bag block splitting again / unsplitting. */
const baggedParts = (shipmentId: string) => prisma.shipmentPart.count({ where: { shipmentId, bagId: { not: null } } });

export class SplitAwbService {
  private async shipment(awb: string) {
    const s = await prisma.shipment.findFirst({
      where: { OR: [{ id: awb }, { awbNo: awb.toUpperCase() }] },
      select: { id: true, awbNo: true, pieces: true, actualWeight: true, chargeableWeight: true, status: true, bagId: true, onHold: true },
    });
    if (!s) throw new NotFoundError(`AWB ${awb} not found`);
    return s;
  }

  async parts(awb: string) {
    const s = await this.shipment(awb);
    const parts = await prisma.shipmentPart.findMany({
      where: { shipmentId: s.id },
      orderBy: { partNo: 'asc' },
      include: { bag: { select: { bagNo: true, status: true, manifest: { select: { manifestNo: true, status: true, runNo: true } } } } },
    });
    return { ...s, parts };
  }

  async split(awb: string, b: SplitBody, user: AuthUser) {
    const s = await this.shipment(awb);
    if (['CANCELLED', 'DELIVERED', 'RTO'].includes(s.status)) throw new BadRequestError(`AWB ${s.awbNo} is ${s.status}`);
    if (s.bagId) throw new BadRequestError(`AWB ${s.awbNo} is already in a bag. Remove it from the bag to split it.`);
    if (await baggedParts(s.id)) throw new BadRequestError('Some parts are already bagged. Remove them from their bags first.');
    const pcs = b.parts.reduce((t, p) => t + p.pieces, 0);
    if (pcs !== s.pieces) throw new BadRequestError(`Parts have ${pcs} pieces but the AWB has ${s.pieces}`);
    await prisma.$transaction(async (tx) => {
      await tx.shipmentPart.deleteMany({ where: { shipmentId: s.id } });
      await tx.shipmentPart.createMany({
        data: b.parts.map((p, i) => ({
          shipmentId: s.id,
          partNo: i + 1,
          pcNo: `${s.awbNo}-${i + 1}`,
          pieces: p.pieces,
          weight: D(p.weight),
          forwardingNo: p.forwardingNo || null,
          remarks: p.remarks || null,
          createdById: user.id,
        })),
      });
      await tx.trackingEvent.create({
        data: { shipmentId: s.id, code: 'SPLIT', description: `AWB split into ${b.parts.length} parts`, eventAt: new Date(), source: 'SYSTEM', createdById: user.id },
      });
    });
    await audit(prisma, user.id, 'shipment', s.id, 'split', { parts: b.parts.length });
    return this.parts(s.id);
  }

  async unsplit(awb: string, user: AuthUser) {
    const s = await this.shipment(awb);
    if (await baggedParts(s.id)) throw new BadRequestError('Some parts are bagged. Remove them from their bags first.');
    const { count } = await prisma.shipmentPart.deleteMany({ where: { shipmentId: s.id } });
    if (!count) throw new BadRequestError(`AWB ${s.awbNo} is not split`);
    await audit(prisma, user.id, 'shipment', s.id, 'unsplit');
    return this.parts(s.id);
  }

  async updatePart(awb: string, partNo: number, b: UpdatePartBody, user: AuthUser) {
    const s = await this.shipment(awb);
    const p = await prisma.shipmentPart.findUnique({ where: { shipmentId_partNo: { shipmentId: s.id, partNo } } });
    if (!p) throw new NotFoundError('Part not found');
    if (b.weight !== undefined && p.bagId) throw new BadRequestError('Part is bagged; remove it from the bag to change its weight');
    await prisma.shipmentPart.update({
      where: { id: p.id },
      data: { forwardingNo: b.forwardingNo, remarks: b.remarks, weight: b.weight === undefined ? undefined : D(b.weight) },
    });
    await audit(prisma, user.id, 'shipment', s.id, 'update_part', { partNo, ...b });
    return this.parts(s.id);
  }
}

export const splitAwbService = new SplitAwbService();

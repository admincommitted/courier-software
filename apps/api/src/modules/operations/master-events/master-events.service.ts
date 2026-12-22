import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import type { MasterEventBody } from './master-events.validation';

/** Manifest > Master Tracking Event: an event on a MAWB / master no., copied to each of its AWBs. */
export class MasterEventsService {
  /** AWBs on this master: their own MAWB no. or their bag's manifest's. */
  private awbsOf(masterNo: string) {
    return prisma.shipment.findMany({
      where: { status: { not: 'CANCELLED' }, OR: [{ mawbNo: masterNo }, { bag: { manifest: { mawbNo: masterNo } } }] },
      select: { id: true, awbNo: true, status: true, destCountry: true },
      orderBy: { awbNo: 'asc' },
    });
  }

  async list(rawMasterNo: string) {
    const masterNo = rawMasterNo.toUpperCase();
    const [events, awbs, manifests] = await Promise.all([
      prisma.masterTrackingEvent.findMany({ where: { masterNo }, orderBy: { eventAt: 'desc' } }),
      this.awbsOf(masterNo),
      prisma.manifest.findMany({ where: { mawbNo: masterNo }, select: { id: true, manifestNo: true, flightNo: true, status: true } }),
    ]);
    return { masterNo, events, awbs, manifests };
  }

  async create(b: MasterEventBody, u: AuthUser) {
    const awbs = await this.awbsOf(b.masterNo);
    if (!awbs.length) throw new BadRequestError(`No AWBs found on master / MAWB ${b.masterNo}`);
    const ev = await prisma.$transaction(async (tx) => {
      const e = await tx.masterTrackingEvent.create({ data: { ...b, awbCount: awbs.length, createdById: u.id } });
      await tx.trackingEvent.createMany({
        data: awbs.map((s) => ({ shipmentId: s.id, code: 'MASTER_EVENT', description: b.description, location: b.location ?? null, eventAt: b.eventAt, source: 'MANUAL' as const, externalKey: `master:${e.id}`, createdById: u.id })),
      });
      return e;
    });
    await audit(prisma, u.id, 'master_event', ev.id, 'create', { masterNo: b.masterNo, awbs: awbs.length });
    return ev;
  }

  /** Deletes the master event and the AWB events made from it. */
  async remove(id: string, u: AuthUser) {
    const e = await prisma.masterTrackingEvent.findUnique({ where: { id } });
    if (!e) throw new NotFoundError('Not Found');
    await prisma.$transaction([
      prisma.trackingEvent.deleteMany({ where: { externalKey: `master:${id}` } }),
      prisma.masterTrackingEvent.delete({ where: { id } }),
    ]);
    await audit(prisma, u.id, 'master_event', id, 'delete', { masterNo: e.masterNo, description: e.description });
    return { ok: true };
  }
}

export const masterEventsService = new MasterEventsService();

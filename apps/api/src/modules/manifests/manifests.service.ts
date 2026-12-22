import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma, type DbTx } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEnd, istStart, istToday } from '../../utils/dates';
import { yymmdd } from '../../utils/scope';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import { storageService } from '../storage/storage.service';
import { bagsService, PART_SHIP } from './bags/bags.service';
import type { ChargeBody, ListManifestsQuery, ManifestBody, UpdateChargeBody, UpdateManifestBody } from './manifests.validation';

export type ManifestImageKind = 'cd' | 'mawb';
export const isImageKind = (k: string): k is ManifestImageKind => k === 'cd' || k === 'mawb';

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export class ManifestsService {
  createManifest(b: ManifestBody, user: AuthUser) {
    return prisma.$transaction(async (tx) => {
      const manifestNo = await nextNumber(tx, `MF${yymmdd()}`, 3);
      // Charges marked "default" in the Manifest charge master start on every manifest at 0.
      const defaults = await tx.masterRecord.findMany({ where: { type: 'manifest-charge', active: true }, select: { name: true, data: true } });
      const charges = defaults.filter((d) => d.data?.default === true).map((d) => ({ name: d.name, amount: 0, createdById: user.id }));
      return tx.manifest.create({ data: { ...b, manifestDate: b.manifestDate ?? istToday(), manifestNo, createdById: user.id, charges: { create: charges } } });
    });
  }

  async update(id: string, b: UpdateManifestBody, user: AuthUser) {
    const m = await this.manifest(id);
    if ((b.hubId && b.hubId !== m.hubId) || (b.vendorId && b.vendorId !== m.vendorId)) {
      if (m.status !== 'OPEN' || m.bags.length) throw new BadRequestError('Hub and vendor can only change on an open manifest with no bags');
    }
    await prisma.manifest.update({ where: { id: m.id }, data: b });
    await audit(prisma, user.id, 'manifest', m.id, 'update', b);
    return this.manifest(m.id);
  }

  async addCharge(id: string, b: ChargeBody, user: AuthUser) {
    const m = await this.manifest(id);
    await prisma.manifestCharge.create({ data: { ...b, manifestId: m.id, createdById: user.id } });
    await audit(prisma, user.id, 'manifest', m.id, 'add_charge', b);
    return this.manifest(m.id);
  }

  async updateCharge(id: string, chargeId: string, b: UpdateChargeBody, user: AuthUser) {
    const m = await this.manifest(id);
    if (!m.charges.some((c) => c.id === chargeId)) throw new NotFoundError('Charge not found');
    await prisma.manifestCharge.update({ where: { id: chargeId }, data: b });
    await audit(prisma, user.id, 'manifest', m.id, 'update_charge', { chargeId, ...b });
    return this.manifest(m.id);
  }

  async removeCharge(id: string, chargeId: string, user: AuthUser) {
    const m = await this.manifest(id);
    const c = m.charges.find((x) => x.id === chargeId);
    if (!c) throw new NotFoundError('Charge not found');
    await prisma.manifestCharge.delete({ where: { id: chargeId } });
    await audit(prisma, user.id, 'manifest', m.id, 'remove_charge', { name: c.name, amount: c.amount });
    return this.manifest(m.id);
  }

  async saveImage(id: string, kind: ManifestImageKind, file: Express.Multer.File | undefined, user: AuthUser) {
    if (!file) throw new BadRequestError('Attach a file (field name "file")');
    const m = await this.manifest(id);
    const path = await storageService.save('docs', file.buffer);
    await prisma.manifest.update({ where: { id: m.id }, data: kind === 'cd' ? { cdImagePath: path } : { mawbImagePath: path } });
    await audit(prisma, user.id, 'manifest', m.id, `${kind}_image`);
    return this.manifest(m.id);
  }

  async image(id: string, kind: ManifestImageKind) {
    const m = await prisma.manifest.findFirst({ where: { OR: [{ id }, { manifestNo: id.toUpperCase() }] }, select: { manifestNo: true, cdImagePath: true, mawbImagePath: true } });
    const path = kind === 'cd' ? m?.cdImagePath : m?.mawbImagePath;
    if (!m || !path) throw new NotFoundError('No image uploaded');
    return { ...(await storageService.read(path)), name: `${m.manifestNo}-${kind}` };
  }

  where(q: ListManifestsQuery): Prisma.ManifestWhereInput {
    const has = (t: string) => ({ contains: t });
    return {
      status: q.status,
      hubId: q.hubId,
      vendorId: q.vendorId,
      lineHaulVendorId: q.lineHaulVendorId,
      manifestDate: q.from || q.to ? { gte: q.from ? istStart(q.from) : undefined, lte: q.to ? istEnd(q.to) : undefined } : undefined,
      OR: q.q ? [{ manifestNo: has(q.q.toUpperCase()) }, { mawbNo: has(q.q) }, { runNo: has(q.q) }, { vehicleNo: has(q.q) }, { cdNo: has(q.q) }, { masterEdiBagNo: has(q.q) }] : undefined,
      bags: q.awbNo
        ? { some: { OR: [{ shipments: { some: { OR: [{ awbNo: q.awbNo.toUpperCase() }, { forwardingNo: q.awbNo }] } } }, { parts: { some: { OR: [{ pcNo: q.awbNo.toUpperCase() }, { forwardingNo: q.awbNo }, { shipment: { awbNo: q.awbNo.toUpperCase() } }] } } }] } }
        : undefined,
    };
  }

  /** List rows with the ITD totals: bags, AWBs, pieces, weights, charges. */
  async list(q: ListManifestsQuery) {
    const rows = await prisma.manifest.findMany({
      where: this.where(q),
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        hub: { select: { code: true, name: true } },
        vendor: { select: { code: true, name: true } },
        charges: { select: { amount: true, gstPercent: true } },
        bags: {
          select: {
            weight: true,
            shipments: { select: { pieces: true, actualWeight: true, volumetricWeight: true, chargeableWeight: true } },
            parts: { select: { pieces: true, weight: true } },
          },
        },
      },
    });
    const ids = [...new Set(rows.flatMap((r) => [r.lineHaulVendorId, r.destHubId]).filter((x): x is string => !!x))];
    const [vendors, hubs] = await Promise.all([
      prisma.vendor.findMany({ where: { id: { in: ids } }, select: { id: true, code: true } }),
      prisma.hub.findMany({ where: { id: { in: ids } }, select: { id: true, code: true } }),
    ]);
    const code = new Map([...vendors, ...hubs].map((x) => [x.id, x.code]));
    return rows.map(({ bags, charges, ...m }) => {
      // A part of a split AWB counts as one line, with its own pieces and weight.
      const ships = [...bags.flatMap((b) => b.shipments), ...bags.flatMap((b) => b.parts).map((p) => ({ pieces: p.pieces, actualWeight: p.weight, volumetricWeight: p.weight, chargeableWeight: p.weight }))];
      const sum = (k: 'actualWeight' | 'volumetricWeight' | 'chargeableWeight') => round3(ships.reduce((t, s) => t + Number(s[k] ?? 0), 0));
      return {
        ...m,
        lineHaulVendorCode: m.lineHaulVendorId ? code.get(m.lineHaulVendorId) ?? null : null,
        destHubCode: m.destHubId ? code.get(m.destHubId) ?? null : null,
        bagCount: bags.length,
        awbCount: ships.length,
        pieces: ships.reduce((n, s) => n + s.pieces, 0),
        bagWeight: round3(bags.reduce((t, b) => t + Number(b.weight ?? 0), 0)),
        actualWeight: sum('actualWeight'),
        volumetricWeight: sum('volumetricWeight'),
        chargeableWeight: sum('chargeableWeight'),
        chargeTotal: Math.round(charges.reduce((t, c) => t + Number(c.amount) * (1 + Number(c.gstPercent) / 100), 0) * 100) / 100,
      };
    });
  }

  /** ITD "Export Billing": one row per manifest with weights and vendor charges (CSV rows, header first). */
  async billingRows(q: ListManifestsQuery): Promise<unknown[][]> {
    const rows = await this.list(q);
    const charges = await prisma.manifestCharge.findMany({ where: { manifestId: { in: rows.map((r) => r.id) } }, select: { manifestId: true, name: true, amount: true } });
    const names = [...new Set(charges.map((c) => c.name))].sort();
    // manifest id -> charge name -> amount
    const byManifest = new Map<string, Map<string, number>>();
    for (const c of charges) {
      const m = byManifest.get(c.manifestId) ?? new Map<string, number>();
      m.set(c.name, (m.get(c.name) ?? 0) + Number(c.amount));
      byManifest.set(c.manifestId, m);
    }
    const header = ['Manifest', 'Manifest date', 'Hub', 'Vendor', 'Line haul vendor', 'MAWB', 'Run no.', 'Flight', 'Vehicle', 'CD no.', 'Bags', 'AWBs', 'Pcs', 'Actual wt', 'Vol. wt', 'Chg wt', 'Vendor wt', ...names, 'Charges incl. GST', 'Status'];
    return [
      header,
      ...rows.map((r) => {
        const mine = byManifest.get(r.id);
        const byName = names.map((n) => mine?.get(n) ?? 0);
        return [r.manifestNo, r.manifestDate?.toISOString().slice(0, 10), r.hub.code, r.vendor.code, r.lineHaulVendorCode, r.mawbNo, r.runNo, r.flightNo, r.vehicleNo, r.cdNo, r.bagCount, r.awbCount, r.pieces, r.actualWeight, r.volumetricWeight, r.chargeableWeight, r.vendorWeight, ...byName, r.chargeTotal, r.status];
      }),
    ];
  }

  /** A manifest by id or manifest no., with bags, AWBs and parts; image paths are replaced by has* flags. */
  async manifest(id: string) {
    const m = await prisma.manifest.findFirst({
      where: { OR: [{ id }, { manifestNo: id.toUpperCase() }] },
      include: {
        hub: true,
        vendor: true,
        charges: { orderBy: { createdAt: 'asc' } },
        bags: {
          include: {
            shipments: {
              select: { id: true, awbNo: true, forwardingNo: true, destCountry: true, destCity: true, pieces: true, actualWeight: true, chargeableWeight: true, contents: true, declaredValue: true, currency: true, consignee: true, serviceId: true },
            },
            parts: { orderBy: { pcNo: 'asc' }, include: { shipment: PART_SHIP } },
          },
        },
      },
    });
    if (!m) throw new NotFoundError('Manifest not found');
    const [lineHaulVendor, destHub] = await Promise.all([
      m.lineHaulVendorId ? prisma.vendor.findUnique({ where: { id: m.lineHaulVendorId }, select: { id: true, code: true, name: true } }) : null,
      m.destHubId ? prisma.hub.findUnique({ where: { id: m.destHubId }, select: { id: true, code: true, name: true } }) : null,
    ]);
    const { cdImagePath, mawbImagePath, ...rest } = m;
    return { ...rest, lineHaulVendor, destHub, hasCdImage: !!cdImagePath, hasMawbImage: !!mawbImagePath };
  }

  async addBag(manifestId: string, bagNo: string) {
    const m = await this.manifest(manifestId);
    if (m.status !== 'OPEN') throw new BadRequestError(`Manifest is ${m.status}`);
    const bag = await bagsService.bag(bagNo);
    if (bag.status !== 'CLOSED') throw new BadRequestError('Close the bag before adding it to a manifest');
    if (bag.manifestId) throw new BadRequestError(`Bag ${bag.bagNo} is already manifested`);
    if (bag.hubId !== m.hubId) throw new BadRequestError('Bag belongs to another hub');
    // Every AWB in the bag must go with this manifest's vendor.
    const inBag = await prisma.shipment.findMany({ where: { OR: [{ bagId: bag.id }, { parts: { some: { bagId: bag.id } } }] }, select: { serviceId: true } });
    const wrong = await prisma.service.findMany({ where: { id: { in: [...new Set(inBag.map((s) => s.serviceId))] }, vendorId: { not: m.vendorId } }, select: { code: true } });
    if (wrong.length) throw new BadRequestError(`Bag has AWBs for another vendor (${wrong.map((w) => w.code).join(', ')})`);
    await prisma.bag.update({ where: { id: bag.id }, data: { manifestId: m.id } });
    return this.manifest(m.id);
  }

  async removeBag(manifestId: string, bagNo: string, user: AuthUser) {
    const m = await this.manifest(manifestId);
    if (m.status !== 'OPEN') throw new BadRequestError(`Manifest is ${m.status}`);
    const bag = m.bags.find((b) => b.bagNo === bagNo.toUpperCase());
    if (!bag) throw new NotFoundError('Bag is not on this manifest');
    await prisma.bag.update({ where: { id: bag.id }, data: { manifestId: null } });
    await audit(prisma, user.id, 'manifest', m.id, 'remove_bag', { bagNo });
    return this.manifest(m.id);
  }

  async close(manifestId: string, user: AuthUser) {
    const m = await this.manifest(manifestId);
    if (m.status !== 'OPEN') throw new BadRequestError(`Manifest is ${m.status}`);
    if (!m.bags.length) throw new BadRequestError('Manifest has no bags');
    const bagIds = m.bags.map((b) => b.id);
    await prisma.$transaction(async (tx) => {
      await tx.manifest.update({ where: { id: m.id }, data: { status: 'CLOSED' } });
      await tx.bag.updateMany({ where: { id: { in: bagIds } }, data: { status: 'MANIFESTED' } });
      const ships = await tx.shipment.findMany({ where: { bagId: { in: bagIds } }, select: { id: true } });
      await tx.shipment.updateMany({ where: { bagId: { in: bagIds }, status: 'BAGGED' }, data: { status: 'MANIFESTED' } });
      await tx.trackingEvent.createMany({
        data: ships.map((s) => ({ shipmentId: s.id, code: 'MANIFESTED', description: `Manifested on ${m.manifestNo}`, eventAt: new Date(), source: 'SYSTEM' as const, createdById: user.id })),
      });
      // Split AWBs: manifested once every part is on a closed manifest, else "partly manifested".
      for (const sp of await this.splitIn(tx, bagIds)) {
        const here = sp.parts.filter((p) => p.bagId && bagIds.includes(p.bagId)).map((p) => p.pcNo);
        const all = sp.parts.every((p) => p.bag?.manifest && p.bag.manifest.status !== 'OPEN');
        await tx.shipment.update({
          where: { id: sp.id },
          data: {
            status: all && sp.status === 'BAGGED' ? 'MANIFESTED' : undefined,
            events: { create: { code: 'MANIFESTED', description: `${all ? 'Manifested' : 'Partly manifested'} on ${m.manifestNo} (${here.join(', ')})`, eventAt: new Date(), source: 'SYSTEM', createdById: user.id } },
          },
        });
      }
    });
    await audit(prisma, user.id, 'manifest', m.id, 'close');
    return this.manifest(m.id);
  }

  async dispatch(manifestId: string, user: AuthUser) {
    const m = await this.manifest(manifestId);
    if (m.status !== 'CLOSED') throw new BadRequestError('Close the manifest before dispatch');
    const bagIds = m.bags.map((b) => b.id);
    await prisma.$transaction(async (tx) => {
      await tx.manifest.update({ where: { id: m.id }, data: { status: 'DISPATCHED', departureAt: m.departureAt ?? new Date() } });
      const ships = await tx.shipment.findMany({ where: { bagId: { in: bagIds } }, select: { id: true } });
      await tx.shipment.updateMany({ where: { bagId: { in: bagIds }, status: 'MANIFESTED' }, data: { status: 'IN_TRANSIT' } });
      const where = [m.flightNo && `flight ${m.flightNo}`, m.mawbNo && `MAWB ${m.mawbNo}`].filter(Boolean).join(', ');
      await tx.trackingEvent.createMany({
        data: ships.map((s) => ({ shipmentId: s.id, code: 'IN_TRANSIT', description: `Departed from ${m.hub.name}${where ? ' (' + where + ')' : ''}`, location: m.hub.city ?? undefined, eventAt: new Date(), source: 'SYSTEM' as const, createdById: user.id })),
      });
      for (const sp of await this.splitIn(tx, bagIds)) {
        const here = sp.parts.filter((p) => p.bagId && bagIds.includes(p.bagId)).map((p) => p.pcNo);
        await tx.shipment.update({
          where: { id: sp.id },
          data: {
            status: sp.status === 'BAGGED' || sp.status === 'MANIFESTED' ? 'IN_TRANSIT' : undefined,
            events: { create: { code: 'IN_TRANSIT', description: `${here.join(', ')} departed from ${m.hub.name}${where ? ' (' + where + ')' : ''}`, location: m.hub.city ?? undefined, eventAt: new Date(), source: 'SYSTEM', createdById: user.id } },
          },
        });
      }
    });
    await audit(prisma, user.id, 'manifest', m.id, 'dispatch');
    return this.manifest(m.id);
  }

  async reopen(manifestId: string, user: AuthUser) {
    const m = await this.manifest(manifestId);
    if (m.status !== 'CLOSED') throw new BadRequestError('Only a closed (not dispatched) manifest can be reopened');
    const bagIds = m.bags.map((b) => b.id);
    await prisma.$transaction([
      prisma.manifest.update({ where: { id: m.id }, data: { status: 'OPEN' } }),
      prisma.bag.updateMany({ where: { id: { in: bagIds } }, data: { status: 'CLOSED' } }),
      prisma.shipment.updateMany({ where: { bagId: { in: bagIds }, status: 'MANIFESTED' }, data: { status: 'BAGGED' } }),
      prisma.shipment.updateMany({ where: { bagId: null, parts: { some: { bagId: { in: bagIds } } }, status: 'MANIFESTED' }, data: { status: 'BAGGED' } }),
    ]);
    await audit(prisma, user.id, 'manifest', m.id, 'reopen');
    return this.manifest(m.id);
  }

  /** Split AWBs with at least one part in these bags, with where every part is. */
  private splitIn(tx: DbTx, bagIds: string[]) {
    return tx.shipment.findMany({
      where: { bagId: null, parts: { some: { bagId: { in: bagIds } } } },
      select: { id: true, status: true, parts: { orderBy: { partNo: 'asc' }, select: { pcNo: true, bagId: true, bag: { select: { manifest: { select: { status: true } } } } } } },
    });
  }

  /** Manifest export: one line per AWB, then one per split-AWB part (CSV rows, header first). */
  async csvRows(manifestId: string) {
    const m = await this.manifest(manifestId);
    const rows: unknown[][] = [['Manifest', 'Bag', 'AWB', 'Forwarding No', 'Consignee', 'Dest City', 'Dest Country', 'Pcs', 'Actual Wt', 'Chg Wt', 'Contents', 'Value', 'Currency']];
    for (const b of m.bags)
      for (const s of b.shipments)
        rows.push([m.manifestNo, b.bagNo, s.awbNo, s.forwardingNo, s.consignee?.name, s.destCity, s.destCountry, s.pieces, s.actualWeight, s.chargeableWeight, s.contents, s.declaredValue, s.currency]);
    for (const b of m.bags)
      for (const p of b.parts)
        rows.push([m.manifestNo, b.bagNo, p.pcNo, p.forwardingNo ?? p.shipment.forwardingNo, p.shipment.consignee?.name, p.shipment.destCity, p.shipment.destCountry, p.pieces, p.weight, p.weight, p.shipment.contents, '', p.shipment.currency]);
    return { name: `${m.manifestNo}.csv`, rows };
  }
}

export const manifestsService = new ManifestsService();

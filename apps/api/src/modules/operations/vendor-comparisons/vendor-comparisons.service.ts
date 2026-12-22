import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { csvObjects } from '../../../utils/csv';
import type { AuthUser } from '../../auth/auth.types';
import type { ComparisonBody, ListComparisonsQuery } from './vendor-comparisons.validation';

const MAX_ROWS = 20_000;
/** SQL Server takes at most ~2100 parameters per query: look AWBs up in chunks. */
const CHUNK = 1000;
const REF_NAMES = ['awb', 'awbno', 'awbnumber', 'forwarding', 'forwardingno', 'forwardingnumber', 'tracking', 'trackingno', 'trackingnumber', 'reference', 'referenceno', 'ref', 'parcelno'];
const VALUE_NAMES = { WEIGHT: ['weight', 'chargeableweight', 'billedweight', 'vendorweight', 'wt', 'chgwt'], CHARGE: ['amount', 'charge', 'charges', 'total', 'grandtotal', 'billedamount', 'freight'] } as const;

/** Value of the first column whose header (lower case, letters and digits only) is one of these names. */
const pick = (row: Record<string, string>, names: readonly string[]) => {
  const k = Object.keys(row).find((x) => names.includes(x.trim().toLowerCase().replace(/[^a-z0-9]/g, '')));
  return k ? row[k]?.trim() : undefined;
};

/** Vendor Reco > Weight / Charge Comparison: the vendor's CSV against our AWBs. */
export class VendorComparisonsService {
  list(q: ListComparisonsQuery) {
    return prisma.vendorComparison.findMany({
      where: { kind: q.kind, referenceNo: q.q ? { contains: q.q } : undefined },
      select: { id: true, kind: true, referenceNo: true, vendorId: true, notes: true, summary: true, createdAt: true, createdById: true },
      orderBy: { createdAt: 'desc' }, take: 300,
    });
  }

  async get(id: string) {
    const c = await prisma.vendorComparison.findUnique({ where: { id } });
    if (!c) throw new NotFoundError('Not Found');
    return c;
  }

  /** CSV of one comparison: file name and rows (header first). */
  async exportRows(id: string) {
    const c = await this.get(id);
    const unit = c.kind === 'WEIGHT' ? 'kg' : 'amount';
    const lines = (c.lines ?? []) as { ref: string; awbNo: string | null; ours: number | null; theirs: number | null; diff: number | null; status: string }[];
    return {
      name: `${c.kind.toLowerCase()}-comparison-${c.referenceNo.replace(/\W+/g, '-')}.csv`,
      rows: [['Ref in file', 'AWB', `Our ${unit}`, `Vendor ${unit}`, 'Difference', 'Status'], ...lines.map((l) => [l.ref, l.awbNo ?? '', l.ours, l.theirs, l.diff, l.status])] as unknown[][],
    };
  }

  /**
   * CSV columns (header names are matched loosely): AWB / Forwarding / Tracking / Reference,
   * and Weight (WEIGHT) or Amount / Charge / Total (CHARGE).
   */
  async create(b: ComparisonBody, u: AuthUser) {
    let rows: Record<string, string>[];
    try {
      rows = csvObjects(b.csv);
    } catch {
      throw new BadRequestError('Could not read the CSV file');
    }
    if (!rows.length) throw new BadRequestError('The file has no rows');
    if (rows.length > MAX_ROWS) throw new BadRequestError('At most 20,000 rows per file');
    const parsed = rows.map((r) => ({ ref: (pick(r, REF_NAMES) ?? '').toUpperCase(), theirs: Number(pick(r, VALUE_NAMES[b.kind])) }));
    if (parsed.every((p) => !p.ref)) throw new BadRequestError(`No AWB / forwarding column found. Use a header like "AWB" and "${b.kind === 'WEIGHT' ? 'Weight' : 'Amount'}".`);
    const refs = [...new Set(parsed.map((p) => p.ref).filter(Boolean))];
    const chunks: string[][] = [];
    for (let i = 0; i < refs.length; i += CHUNK) chunks.push(refs.slice(i, i + CHUNK));
    const ships = (
      await Promise.all(
        chunks.map((chunk) =>
          prisma.shipment.findMany({
            where: { OR: [{ awbNo: { in: chunk } }, { forwardingNo: { in: chunk } }, { forwardingNo2: { in: chunk } }] },
            select: { id: true, awbNo: true, forwardingNo: true, forwardingNo2: true, chargeableWeight: true, purchaseAmount: true, vendorCost: true },
          }),
        ),
      )
    ).flat();
    // ref -> first AWB (in lookup order) that has it as AWB no. or either forwarding no.
    const byRef = new Map<string, (typeof ships)[number]>();
    for (const s of ships) for (const k of [s.awbNo, s.forwardingNo, s.forwardingNo2]) if (k && !byRef.has(k)) byRef.set(k, s);
    const tol = b.tolerance ?? (b.kind === 'WEIGHT' ? 0 : 1);
    const seen = new Set<string>();
    const lines = parsed.filter((p) => p.ref).map((p) => {
      const s = byRef.get(p.ref);
      if (!Number.isFinite(p.theirs)) return { ref: p.ref, awbNo: s?.awbNo ?? null, shipmentId: s?.id ?? null, ours: null, theirs: null, diff: null, status: 'BAD_VALUE' };
      if (!s) return { ref: p.ref, awbNo: null, shipmentId: null, ours: null, theirs: p.theirs, diff: null, status: 'NOT_FOUND' };
      const dup = seen.has(s.id);
      seen.add(s.id);
      const oursRaw = b.kind === 'WEIGHT' ? s.chargeableWeight : (s.vendorCost ?? s.purchaseAmount);
      if (oursRaw === null) return { ref: p.ref, awbNo: s.awbNo, shipmentId: s.id, ours: null, theirs: p.theirs, diff: null, status: 'NO_COST' };
      const ours = Number(oursRaw);
      const diff = Math.round((p.theirs - ours) * 1000) / 1000;
      const status = dup ? 'DUPLICATE' : Math.abs(diff) <= tol ? 'MATCHED' : diff > 0 ? 'HIGHER' : 'LOWER';
      return { ref: p.ref, awbNo: s.awbNo, shipmentId: s.id, ours, theirs: p.theirs, diff, status };
    });
    const count = (st: string) => lines.filter((l) => l.status === st).length;
    const summary = {
      rows: lines.length, matched: count('MATCHED'), higher: count('HIGHER'), lower: count('LOWER'), notFound: count('NOT_FOUND'), noCost: count('NO_COST'), duplicate: count('DUPLICATE'), badValue: count('BAD_VALUE'),
      extra: Math.round(lines.reduce((s, l) => s + (l.status === 'HIGHER' ? l.diff! : 0), 0) * 1000) / 1000, tolerance: tol,
    };
    const c = await prisma.vendorComparison.create({ data: { kind: b.kind, referenceNo: b.referenceNo, vendorId: b.vendorId ?? null, notes: b.notes ?? null, lines: toJson(lines), summary: toJson(summary), createdById: u.id } });
    await audit(prisma, u.id, 'vendor_comparison', c.id, 'create', { kind: b.kind, referenceNo: b.referenceNo, summary });
    return c;
  }

  async remove(id: string, u: AuthUser) {
    await this.get(id);
    await prisma.vendorComparison.delete({ where: { id } });
    await audit(prisma, u.id, 'vendor_comparison', id, 'delete');
    return { ok: true };
  }
}

export const vendorComparisonsService = new VendorComparisonsService();

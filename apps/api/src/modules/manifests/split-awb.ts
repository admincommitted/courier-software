/**
 * ITD "Split AWB": one AWB cut into parts. Each part has its own PC number (<AWB>-<n>),
 * pieces, weight and forwarding no., and is scanned into a bag on its own, so the parts
 * of one AWB can travel in different bags and on different manifests (partial manifest).
 * The split / unsplit endpoints are in ./split; this file keeps the shared filters and helpers.
 */
import type { Prisma } from '../../lib/prisma';

/** AWBs not (fully) on a manifest: no bag / bag not manifested, or a split AWB with a part still off a manifest. */
export const UNMANIFESTED: Prisma.ShipmentWhereInput = {
  OR: [
    { bagId: null, parts: { none: {} } },
    { bag: { manifestId: null } },
    { parts: { some: { OR: [{ bagId: null }, { bag: { manifestId: null } }] } } },
  ],
};
/** In a bag: the AWB itself, or any part of a split AWB. */
export const BAGGED: Prisma.ShipmentWhereInput = { OR: [{ bagId: { not: null } }, { parts: { some: { bagId: { not: null } } } }] };

/** A PC number looks like "<AWB>-<n>" (also accepts "<AWB>/<n>"). */
export function parsePcNo(code: string): { awbNo: string; partNo: number } | null {
  const m = /^(.+)[-/](\d{1,3})$/.exec(code.trim().toUpperCase());
  return m ? { awbNo: m[1], partNo: Number(m[2]) } : null;
}

export { splitBody as SplitSchema } from './split/split.validation';
export { SplitAwbService, splitAwbService } from './split/split.service';

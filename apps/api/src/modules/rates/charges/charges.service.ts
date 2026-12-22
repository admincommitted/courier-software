import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import { DEFAULT_CHARGES } from '../default-charges';
import { RateError } from '../rate-engine';
import { applySalesBilling } from '../sales-billing';
import type { ChargeMasterBody, SalesBillingPreviewBody, UpdateChargeMasterBody } from './charges.validation';

const codeTaken = async (code: string) => !!(await prisma.chargeMaster.findUnique({ where: { code }, select: { id: true } }));

/** Charge master (ODA, packing, duty...) and the sales billing preview of the booking form. */
export class ChargesService {
  list() {
    return prisma.chargeMaster.findMany({ orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }, { code: 'asc' }] });
  }

  async create(b: ChargeMasterBody, user: AuthUser) {
    if (await codeTaken(b.code)) throw new BadRequestError(`Charge ${b.code} already exists`);
    const c = await prisma.chargeMaster.create({ data: b });
    await audit(prisma, user.id, 'chargeMaster', c.id, 'create', b);
    return c;
  }

  async update(id: string, b: UpdateChargeMasterBody, user: AuthUser) {
    const c = await prisma.chargeMaster.findUnique({ where: { id }, select: { code: true } });
    if (!c) throw new NotFoundError('Not Found');
    if (b.code && b.code !== c.code && (await codeTaken(b.code))) throw new BadRequestError(`Charge ${b.code} already exists`);
    const u = await prisma.chargeMaster.update({ where: { id }, data: b });
    await audit(prisma, user.id, 'chargeMaster', id, 'update', b);
    return u;
  }

  /** Adds the common charges that are not in the master yet (existing ones are left as they are). */
  async loadDefaults() {
    const have = new Set(
      (await prisma.chargeMaster.findMany({ where: { code: { in: DEFAULT_CHARGES.map((c) => c.code) } }, select: { code: true } })).map((c) => c.code),
    );
    const missing = DEFAULT_CHARGES.map((c, i) => ({ ...c, sortOrder: i })).filter((c) => !have.has(c.code));
    if (missing.length) await prisma.chargeMaster.createMany({ data: missing });
    return { added: missing.length };
  }

  /** Sales billing worked out on the server (same code as saving), for the booking form. */
  preview(b: SalesBillingPreviewBody) {
    try {
      return applySalesBilling(b.base, b.override ?? null, Number(process.env.GST_RATE ?? 18));
    } catch (e) {
      if (e instanceof RateError) throw new BadRequestError(e.message);
      throw e;
    }
  }
}

export const chargesService = new ChargesService();

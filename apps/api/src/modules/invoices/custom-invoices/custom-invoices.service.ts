import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { audit, auditChange } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import { CI_COLUMNS, CI_COMPANY, CI_CUSTOMER, CI_OPTIONS, CustomInvoice, fromRecord, TYPE } from '../custom-invoice';

const isDefault = (data: unknown) => !!(data as { isSystemDefault?: boolean } | null)?.isSystemDefault;

/** ITD "Custom Invoice": invoice print layouts kept as MasterRecord rows of type "custom-invoice". */
export class CustomInvoicesService {
  /** Every column / flag a layout can pick, with its label. */
  catalog() {
    const shape = (l: readonly (readonly [string, string])[]) => l.map(([key, label]) => ({ key, label }));
    return { columns: shape(CI_COLUMNS), company: shape(CI_COMPANY), options: shape(CI_OPTIONS), customer: shape(CI_CUSTOMER) };
  }

  async list() {
    return (await prisma.masterRecord.findMany({ where: { type: TYPE }, orderBy: { code: 'asc' } })).map(fromRecord);
  }

  /** By id or code. */
  async get(id: string) {
    const r = await prisma.masterRecord.findFirst({ where: { type: TYPE, OR: [{ id }, { code: id.toUpperCase() }] } });
    if (!r) throw new NotFoundError('Custom invoice not found');
    return fromRecord(r);
  }

  create(b: CustomInvoice, u: AuthUser) {
    return this.save(null, b, u);
  }

  async update(id: string, b: CustomInvoice, u: AuthUser) {
    return this.save((await this.get(id)).id, b, u);
  }

  private async save(id: string | null, b: CustomInvoice, u: AuthUser) {
    const { code, name, active, ...data } = b;
    const [old, dup] = await Promise.all([
      id ? prisma.masterRecord.findUnique({ where: { id } }) : null,
      prisma.masterRecord.findFirst({ where: { type: TYPE, code, NOT: id ? { id } : undefined }, select: { id: true } }),
    ]);
    if (dup) throw new BadRequestError(`Custom invoice ${code} already exists`);
    const rec = await prisma.$transaction(async (tx) => {
      // only one system default
      if (b.isSystemDefault) {
        const others = await tx.masterRecord.findMany({ where: { type: TYPE, NOT: id ? { id } : undefined }, select: { id: true, data: true } });
        for (const r of others.filter((x) => isDefault(x.data))) {
          await tx.masterRecord.update({ where: { id: r.id }, data: { data: toJson({ ...(r.data as object), isSystemDefault: false }) } });
        }
      }
      const row = { type: TYPE, code, name, active, data: toJson(data) };
      return id ? tx.masterRecord.update({ where: { id }, data: row }) : tx.masterRecord.create({ data: { ...row, createdById: u.id } });
    });
    if (old) await auditChange(prisma, u.id, 'custom-invoice', rec.id, { code: old.code, name: old.name, active: old.active, data: old.data }, { code: rec.code, name: rec.name, active: rec.active, data: rec.data });
    else await audit(prisma, u.id, 'custom-invoice', rec.id, 'create', { created: { code: rec.code, name: rec.name } });
    return fromRecord(rec);
  }
}

export const customInvoicesService = new CustomInvoicesService();

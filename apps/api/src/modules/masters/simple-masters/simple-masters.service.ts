import { BadRequestError, NotFoundError } from '../../../core/http';
import { Prisma, prisma, toJson } from '../../../lib/prisma';
import { audit, auditChange, auditDelete } from '../../../utils/audit';
import { csvObjects } from '../../../utils/csv';
import { check, type RuleName } from '../../../utils/validators';
import type { AuthUser } from '../../auth/auth.types';
import { CODE_FORMAT, dependentsOf, LINK_KINDS, type MasterField, type MasterType, masterType } from '../master-types';
import type { ListQuery, RecordBody } from './simple-masters.validation';

const isLink = (f: MasterField) => (LINK_KINDS as readonly string[]).includes(f.kind);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Turns one field's raw value into the stored value, or returns an error message. */
function cleanField(f: MasterField, raw: unknown): { value?: unknown; error?: string } {
  if (f.kind === 'list') {
    const items = (Array.isArray(raw) ? raw : String(raw ?? '').split(/[,\n;]/)).map((x) => String(x).trim().toUpperCase()).filter(Boolean);
    if (!items.length) return f.required ? { error: `${f.label} is required` } : { value: undefined };
    if (f.format) {
      const bad = items.find((x) => check(f.format as RuleName, x));
      if (bad) return { error: `${f.label}: "${bad}" - ${check(f.format as RuleName, bad)}` };
    }
    return items.length > 5000 ? { error: `${f.label}: at most 5000 entries` } : { value: [...new Set(items)] };
  }
  const empty = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
  if (empty) return f.required ? { error: `${f.label} is required` } : { value: undefined };
  switch (f.kind) {
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
      return Number.isFinite(n) ? { value: n } : { error: `${f.label} must be a number` };
    }
    case 'bool': {
      if (typeof raw === 'boolean') return { value: raw };
      const s = String(raw).trim().toLowerCase();
      if (['yes', 'y', 'true', '1'].includes(s)) return { value: true };
      if (['no', 'n', 'false', '0'].includes(s)) return { value: false };
      return { error: `${f.label} must be yes or no` };
    }
    case 'date': {
      const s = String(raw).trim();
      return DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? { value: s } : { error: `${f.label} must be a date (YYYY-MM-DD)` };
    }
    case 'select': {
      const s = String(raw).trim().toUpperCase();
      return f.options?.includes(s) ? { value: s } : { error: `${f.label} must be one of ${f.options?.join(', ')}` };
    }
    case 'email': {
      const s = String(raw).trim();
      return EMAIL_RE.test(s) ? { value: s } : { error: `${f.label} is not a valid email` };
    }
    default: {
      const s = String(raw).trim();
      const bad = f.format ? check(f.format as RuleName, s) : null;
      if (bad) return { error: `${f.label}: ${bad}` };
      if (f.format && ['gstin', 'pan', 'ifsc', 'iec', 'country', 'hsCode'].includes(f.format)) return { value: s.toUpperCase().replace(/\s+/g, '') };
      return s.length > 2000 ? { error: `${f.label} is too long` } : { value: s };
    }
  }
}

type Existing = { code: string | null; name: string; data: unknown; active: boolean };
type Named = { id: string; code: string | null; name: string };

/** The small ITD masters (product, mode, country, popup...): one MasterRecord row per record, extra fields in `data`. */
export class SimpleMastersService {
  def(type: string): MasterType {
    const d = masterType(type);
    if (!d) throw new NotFoundError(`Unknown master: ${type}`);
    return d;
  }

  async list(type: string, q: ListQuery) {
    const d = this.def(type);
    const where: Prisma.MasterRecordWhereInput = { type: d.type };
    if (q.active) where.active = q.active === 'true';
    if (q.q) where.OR = [{ name: { contains: q.q } }, { code: { contains: q.q } }];
    const [total, items] = await Promise.all([
      prisma.masterRecord.count({ where }),
      prisma.masterRecord.findMany({ where, orderBy: [{ code: 'asc' }, { name: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items, refs: await this.refNames(d, items) };
  }

  /** Active records for dropdowns. */
  options(type: string) {
    const d = this.def(type);
    return prisma.masterRecord.findMany({
      where: { type: d.type, active: true }, orderBy: [{ code: 'asc' }, { name: 'asc' }], select: { id: true, code: true, name: true }, take: 5000,
    });
  }

  /** id -> "CODE · Name" for the linked fields shown in a list. */
  private async refNames(d: MasterType, items: { data: unknown }[]) {
    const ids: Record<string, Set<string>> = {};
    for (const it of items) {
      const data = (it.data ?? {}) as Record<string, unknown>;
      for (const f of d.fields) {
        const v = data[f.key];
        if (typeof v === 'string' && v && isLink(f)) (ids[f.kind] ??= new Set()).add(v);
      }
    }
    const args = (k: string) => ({ where: { id: { in: [...ids[k]] } }, select: { id: true, code: true, name: true } });
    const none: Promise<Named[]> = Promise.resolve([]);
    // the linked tables are independent: read them together
    const lists = await Promise.all([
      ids.ref ? prisma.masterRecord.findMany(args('ref')) : none,
      ids.hub ? prisma.hub.findMany(args('hub')) : none,
      ids.customer ? prisma.customer.findMany(args('customer')) : none,
      ids.service ? prisma.service.findMany(args('service')) : none,
      ids.vendor ? prisma.vendor.findMany(args('vendor')) : none,
      ids.zone ? prisma.zone.findMany(args('zone')) : none,
      ids.charge ? prisma.chargeMaster.findMany(args('charge')) : none,
    ]);
    const out: Record<string, string> = {};
    for (const rows of lists) for (const r of rows as Named[]) out[r.id] = r.code ? `${r.code} · ${r.name}` : r.name;
    return out;
  }

  /** Checks and normalises a record; refs may be given as id or code (CSV import uses codes). */
  async clean(d: MasterType, b: RecordBody, existing?: Existing) {
    const errors: string[] = [];
    const codeMode = d.code ?? 'required';
    let code: string | null = b.code === undefined ? (existing?.code ?? null) : b.code?.trim() ? b.code.trim().toUpperCase() : null;
    if (codeMode === 'none') code = null;
    if (codeMode === 'required' && !code) errors.push(`${d.codeLabel ?? 'Code'} is required`);
    const codeRule = CODE_FORMAT[d.type] as RuleName | undefined;
    if (code && codeRule && check(codeRule, code)) errors.push(`${d.codeLabel ?? 'Code'}: ${check(codeRule, code)}`);
    const prev = (existing?.data ?? {}) as Record<string, unknown>;
    const given = b.data ?? {};
    const data: Record<string, unknown> = {};
    for (const f of d.fields) {
      const raw = f.key in given ? given[f.key] : prev[f.key];
      const r = cleanField(f, raw);
      if (r.error) {
        errors.push(r.error);
        continue;
      }
      if (r.value === undefined) continue;
      if (isLink(f)) {
        const id = await this.resolveRef(f, String(r.value));
        if (!id) errors.push(`${f.label} "${r.value}" not found`);
        else data[f.key] = id;
      } else data[f.key] = r.value;
    }
    const unknownKeys = Object.keys(given).filter((k) => !d.fields.some((f) => f.key === k));
    if (unknownKeys.length) errors.push(`Unknown field(s): ${unknownKeys.join(', ')}`);
    if (errors.length) throw new BadRequestError(errors.join('; '), { errors: errors.map((message) => ({ path: '', message })) });
    return { code, name: b.name, active: b.active ?? existing?.active ?? true, data };
  }

  private async resolveRef(f: MasterField, v: string): Promise<string | null> {
    const where = { OR: [{ id: v }, { code: v.toUpperCase() }] };
    const select = { id: true } as const;
    switch (f.kind) {
      case 'hub': return (await prisma.hub.findFirst({ where, select }))?.id ?? null;
      case 'customer': return (await prisma.customer.findFirst({ where, select }))?.id ?? null;
      case 'service': return (await prisma.service.findFirst({ where, select }))?.id ?? null;
      case 'vendor': return (await prisma.vendor.findFirst({ where, select }))?.id ?? null;
      case 'zone': return (await prisma.zone.findFirst({ where, select }))?.id ?? null;
      case 'charge': return (await prisma.chargeMaster.findFirst({ where, select }))?.id ?? null;
      default: return (await prisma.masterRecord.findFirst({ where: { type: f.ref!, ...where }, select }))?.id ?? null;
    }
  }

  private async duplicateCheck(type: string, code: string | null, id?: string) {
    if (!code) return;
    const other = await prisma.masterRecord.findFirst({ where: { type, code, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
    if (other) throw new BadRequestError(`Code ${code} already exists`);
  }

  async create(type: string, b: RecordBody, u: AuthUser) {
    const d = this.def(type);
    const rec = await this.clean(d, b);
    await this.duplicateCheck(d.type, rec.code);
    const row = await prisma.masterRecord.create({ data: { type: d.type, ...rec, data: toJson(rec.data), createdById: u.id } });
    await audit(prisma, u.id, `master:${d.type}`, row.id, 'create', rec);
    return row;
  }

  async update(type: string, id: string, b: Partial<RecordBody>, u: AuthUser) {
    const d = this.def(type);
    const existing = await prisma.masterRecord.findFirst({ where: { id, type: d.type } });
    if (!existing) throw new NotFoundError('Record not found');
    const rec = await this.clean(d, { name: b.name ?? existing.name, code: b.code, active: b.active, data: b.data }, existing);
    await this.duplicateCheck(d.type, rec.code, id);
    const row = await prisma.masterRecord.update({ where: { id }, data: { ...rec, data: toJson(rec.data) } });
    await auditChange(prisma, u.id, `master:${d.type}`, id, { code: existing.code, name: existing.name, active: existing.active, data: existing.data }, rec);
    return row;
  }

  async remove(type: string, id: string, u: AuthUser) {
    const d = this.def(type);
    const existing = await prisma.masterRecord.findFirst({ where: { id, type: d.type } });
    if (!existing) throw new NotFoundError('Record not found');
    for (const dep of dependentsOf(d.type)) {
      // `data` is JSON text: only rows whose text holds the id can point at it, then the exact field is checked
      const rows = await prisma.masterRecord.findMany({ where: { type: dep.type, data: { contains: id } }, select: { name: true, data: true } });
      const user = rows.find((r) => (r.data as Record<string, unknown>)?.[dep.key] === id);
      if (user) throw new BadRequestError(`In use by ${masterType(dep.type)?.label} "${user.name}". Make it inactive instead.`);
    }
    await prisma.masterRecord.delete({ where: { id } });
    await auditDelete(prisma, u.id, `master:${d.type}`, id, { code: existing.code, name: existing.name, active: existing.active, data: existing.data });
    return { ok: true };
  }

  header(d: MasterType) {
    return [...(d.code === 'none' ? [] : ['code']), 'name', ...d.fields.map((f) => f.key), 'active'];
  }

  /** CSV of every record of a type: header row first; refs written as codes so the file can be imported again. */
  async exportRows(type: string) {
    const d = this.def(type);
    const rows = await prisma.masterRecord.findMany({ where: { type: d.type }, orderBy: [{ code: 'asc' }, { name: 'asc' }] });
    const refs = await this.refCodes(d, rows);
    return {
      d,
      header: this.header(d),
      rows: rows.map((r) => {
        const data = (r.data ?? {}) as Record<string, unknown>;
        const vals = d.fields.map((f) => {
          const v = data[f.key];
          if (v === undefined || v === null) return '';
          if (isLink(f)) return refs[String(v)] ?? '';
          if (f.kind === 'bool') return v ? 'yes' : 'no';
          if (Array.isArray(v)) return v.join(', ');
          return v;
        });
        return [...(d.code === 'none' ? [] : [r.code ?? '']), r.name, ...vals, r.active ? 'yes' : 'no'];
      }),
    };
  }

  /** Export writes refs as codes so the file can be imported again. */
  private async refCodes(d: MasterType, rows: { data: unknown }[]) {
    const names = await this.refNames(d, rows);
    return Object.fromEntries(Object.entries(names).map(([id, label]) => [id, label.split(' · ')[0]]));
  }

  /** CSV import: rows with a code that exists are updated, others are added. */
  async import(type: string, csv: string, u: AuthUser) {
    const d = this.def(type);
    const rows = csvObjects(csv);
    if (rows.length > 20000) throw new BadRequestError('At most 20,000 rows per file');
    const errors: { row: number; error: string }[] = [];
    let created = 0;
    let updated = 0;
    for (const [i, r] of rows.entries()) {
      const data: Record<string, unknown> = {};
      for (const f of d.fields) {
        const v = r[f.key.toLowerCase()] ?? r[f.label.toLowerCase()];
        if (v !== undefined && v !== '') data[f.key] = v;
      }
      const activeRaw = (r.active ?? r.status ?? '').toLowerCase();
      const body = { code: r.code || null, name: r.name ?? '', data, active: activeRaw === '' ? undefined : ['yes', 'true', '1', 'active'].includes(activeRaw) };
      try {
        if (!body.name) throw new BadRequestError(`${d.nameLabel ?? 'Name'} is required`);
        const code = d.code === 'none' ? null : body.code?.trim().toUpperCase() || null;
        const existing = code ? await prisma.masterRecord.findFirst({ where: { type: d.type, code }, select: { id: true } }) : null;
        if (existing) {
          await this.update(d.type, existing.id, body, u);
          updated++;
        } else {
          await this.create(d.type, body, u);
          created++;
        }
      } catch (e) {
        errors.push({ row: i + 2, error: (e as Error)?.message || 'Failed' });
      }
    }
    return { rows: rows.length, created, updated, errors: errors.slice(0, 200) };
  }

  /** Portal popups live today for this customer: ALL, or SINGLE / MULTIPLE naming its code. */
  async livePopups(customerCode?: string | null) {
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const rows = await prisma.masterRecord.findMany({ where: { type: 'popup', active: true }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, data: true } });
    return rows
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((r): Record<string, any> => ({ id: r.id, title: r.name, ...(r.data as Record<string, unknown>) }))
      .filter((p) => p.from <= today && p.till >= today)
      .filter((p) => p.target === 'ALL' || ((p.target === 'SINGLE' || p.target === 'MULTIPLE') && !!customerCode && (p.customers ?? []).map((c: string) => String(c).toUpperCase()).includes(customerCode.toUpperCase())))
      .map(({ id, title, description, buttonText }) => ({ id, title, description, buttonText: buttonText ?? null }));
  }

  /** Popups for the signed-in portal user's customer. */
  async portalAnnouncements(u: AuthUser) {
    const c = u.customerId ? await prisma.customer.findUnique({ where: { id: u.customerId }, select: { code: true } }) : null;
    return this.livePopups(c?.code);
  }
}

export const simpleMastersService = new SimpleMastersService();

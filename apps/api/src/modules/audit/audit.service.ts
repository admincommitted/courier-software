import { ForbiddenError } from '../../core/http';
import { Prisma, prisma } from '../../lib/prisma';
import { type Changes, diff } from '../../utils/audit';
import { csvCell } from '../../utils/csv';
import { pageArgs } from '../../utils/pagination';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { istRange } from '../reports/aggregate';
import type { LogQuery } from './audit.validation';

/**
 * Read side of the audit log: one record's history, and the full log with
 * filters. There is no write or delete here; rows only come from audit().
 */

/** Which permission module a history entity belongs to (its "<module>:history" right). */
export function moduleOf(entity: string): string | null {
  if (entity.startsWith('master:')) return 'masters';
  const map: Record<string, string> = {
    shipment: 'awb', customer: 'customers', addressBook: 'customers', vendor: 'vendors', vendor_note: 'vendors', service: 'services',
    hub: 'hubs', company: 'companies', invoice_series: 'companies', zone: 'zones', user: 'users', role: 'roles',
    contract: 'contracts', chargeMaster: 'contracts', fsc: 'contracts', weightRule: 'contracts', spot_rate: 'contracts',
    invoice: 'invoice', 'custom-invoice': 'invoice', irn_generate: 'invoice', irn_cancel: 'invoice',
    manifest: 'manifest', bag: 'manifest', customer_manifest: 'manifest', pickup: 'pickup', drs: 'drs', transfer: 'transfer',
    receipt: 'accounts', refund: 'accounts', bank_account: 'accounts', bank_transfer: 'accounts', opening_balance: 'accounts', field_cash: 'accounts', note: 'accounts',
    purchase_bill: 'purchase', vendor_payment: 'purchase', vendor_cost_import: 'purchase', vendor_comparison: 'purchase',
    inquiry: 'crm', ticket: 'crm', notification: 'notifications', notification_template: 'notifications',
    customs: 'customs', 'customs-batch': 'customs', saved_report: 'reports', pincode: 'hubs',
  };
  return map[entity] ?? null;
}

const LABELS: Record<string, string> = {
  shipment: 'AWB', customer: 'Customer', vendor: 'Vendor', service: 'Service', hub: 'Hub', company: 'Company', invoice_series: 'Invoice range',
  zone: 'Zone', user: 'User', contract: 'Rate contract', 'custom-invoice': 'Custom invoice', field_cash: 'Field cash', invoice: 'Invoice', manifest: 'Manifest',
};
export const entityLabel = (e: string) => LABELS[e] ?? (e.startsWith('master:') ? `Master: ${e.slice(7)}` : e.replace(/[_-]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));

type Row = { id: string; userId: string | null; entity: string; entityId: string; action: string; data: unknown; createdAt: Date };

/** One log row in a single shape: field changes, or the created / deleted record, plus any other details. */
export function normalize(r: Row) {
  const d = (r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {}) as Record<string, unknown>;
  let changes: Changes | null = (d.changes as Changes) ?? null;
  // Older rows kept { before, after } or { _before, _after }
  if (!changes && d.before && d.after) changes = diff(d.before, d.after);
  if (!changes && d._before && d._after) changes = diff(d._before, d._after);
  const skip = new Set(['changes', 'before', 'after', '_before', '_after', 'created', 'deleted']);
  const details = Object.fromEntries(Object.entries(d).filter(([k]) => !skip.has(k)));
  return {
    id: r.id, at: r.createdAt, userId: r.userId, entity: r.entity, entityLabel: entityLabel(r.entity), entityId: r.entityId, action: r.action,
    changes: changes ? Object.entries(changes).map(([field, c]) => ({ field, from: c.from, to: c.to })) : [],
    created: (d.created as Record<string, unknown>) ?? null,
    deleted: (d.deleted as Record<string, unknown>) ?? null,
    details: Object.keys(details).length ? details : null,
  };
}

type Labelled = { id: string; label: string };
const codeName = (x: { id: string; code: string; name: string }): Labelled => ({ id: x.id, label: `${x.code} · ${x.name}` });

export class AuditService {
  /** Readable names for the records in a page of rows (AWB no., customer code...). */
  private async labels(rows: Row[]) {
    const ids = (e: string) => [...new Set(rows.filter((r) => r.entity === e).map((r) => r.entityId))];
    const out = new Map<string, string>();
    const put = (e: string, list: Labelled[]) => list.forEach((x) => out.set(`${e}:${x.id}`, x.label));
    const cn = { id: true, code: true, name: true } as const;
    // a table is read only when the page has rows of it
    const load = async (e: string, find: (in_: string[]) => Promise<Labelled[]>) => {
      const list = ids(e);
      if (list.length) put(e, await find(list));
    };
    const masterIds = [...new Set(rows.filter((r) => r.entity.startsWith('master:') || r.entity === 'custom-invoice').map((r) => r.entityId))];
    await Promise.all([
      load('shipment', async (i) => (await prisma.shipment.findMany({ where: { id: { in: i } }, select: { id: true, awbNo: true } })).map((x) => ({ id: x.id, label: x.awbNo }))),
      load('customer', async (i) => (await prisma.customer.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('vendor', async (i) => (await prisma.vendor.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('service', async (i) => (await prisma.service.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('hub', async (i) => (await prisma.hub.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('company', async (i) => (await prisma.company.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('zone', async (i) => (await prisma.zone.findMany({ where: { id: { in: i } }, select: cn })).map(codeName)),
      load('user', async (i) => (await prisma.user.findMany({ where: { id: { in: i } }, select: { id: true, name: true, email: true } })).map((x) => ({ id: x.id, label: `${x.name} (${x.email})` }))),
      masterIds.length
        ? prisma.masterRecord.findMany({ where: { id: { in: masterIds } }, select: { id: true, code: true, name: true } }).then((l) => {
            const byId = new Map(l.map((x) => [x.id, x.code ? `${x.code} · ${x.name}` : x.name]));
            for (const r of rows) {
              const label = byId.get(r.entityId);
              if (label !== undefined) out.set(`${r.entity}:${r.entityId}`, label);
            }
          })
        : undefined,
    ]);
    return out;
  }

  private async withNames(rows: Row[]) {
    const userIds = [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
    const [users, labels] = await Promise.all([
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
      this.labels(rows),
    ]);
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => {
      const n = normalize(r);
      // a deleted record has no row left: name it from its saved copy
      const del = n.deleted as { code?: string; name?: string; awbNo?: string } | null;
      const fallback = del ? [del.awbNo ?? del.code, del.name].filter(Boolean).join(' · ') : '';
      return { ...n, by: r.userId ? names.get(r.userId) ?? 'Unknown user' : 'System', record: labels.get(`${r.entity}:${r.entityId}`) ?? (fallback || r.entityId) };
    });
  }

  canSee(user: AuthUser, entity: string) {
    if (user.customerId) return false;
    if (hasPermission(user.permissions, 'audit:view')) return true;
    const m = moduleOf(entity);
    return !!m && hasPermission(user.permissions, `${m}:history`);
  }

  async record(entity: string, entityId: string, user: AuthUser) {
    if (!this.canSee(user, entity)) throw new ForbiddenError(`Missing permission: ${moduleOf(entity) ?? 'audit'}:history`);
    // a service or vendor history also shows its settings / switches / API mapping rows (same entity)
    const rows = await prisma.auditLog.findMany({ where: { entity, entityId }, orderBy: { createdAt: 'desc' }, take: 500 });
    return { entity, entityLabel: entityLabel(entity), entityId, rows: await this.withNames(rows) };
  }

  private where(q: LogQuery): Prisma.AuditLogWhereInput {
    return {
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.entity ? (q.entity === 'master' ? { entity: { startsWith: 'master:' } } : { entity: q.entity }) : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.from || q.to ? { createdAt: istRange(q.from ?? '2000-01-01', q.to ?? '2999-12-31') } : {}),
    };
  }

  async list(q: LogQuery) {
    let where = this.where(q);
    // search by AWB / code: find matching record ids first
    if (q.q) {
      const t = q.q.trim();
      const code = t.toUpperCase();
      const id = { id: true } as const;
      const [ships, custs, vens, svcs, masters] = await Promise.all([
        prisma.shipment.findMany({ where: { awbNo: code }, select: id }),
        prisma.customer.findMany({ where: { code }, select: id }),
        prisma.vendor.findMany({ where: { code }, select: id }),
        prisma.service.findMany({ where: { code }, select: id }),
        prisma.masterRecord.findMany({ where: { code }, select: id }),
      ]);
      const ids = [...ships, ...custs, ...vens, ...svcs, ...masters].map((x) => x.id);
      where = { ...where, entityId: { in: [...ids, t] } };
    }
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items: await this.withNames(rows) };
  }

  async options() {
    const [entities, actions, users] = await Promise.all([
      prisma.auditLog.groupBy({ by: ['entity'], _count: { _all: true } }),
      prisma.auditLog.groupBy({ by: ['action'], _count: { _all: true } }),
      prisma.user.findMany({ where: { customerId: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    const ents = new Map<string, number>();
    for (const e of entities) {
      const key = e.entity.startsWith('master:') ? 'master' : e.entity;
      ents.set(key, (ents.get(key) ?? 0) + e._count._all);
    }
    return {
      entities: [...ents].map(([value, count]) => ({ value, label: value === 'master' ? 'Other masters' : entityLabel(value), count })).sort((a, b) => a.label.localeCompare(b.label)),
      actions: actions.map((a) => a.action).sort(),
      users,
    };
  }

  /** CSV text (first 500 rows of the filter), one line per changed field. */
  async csv(q: LogQuery) {
    const res = await this.list({ ...q, page: 1, pageSize: 500 });
    const show = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
    const lines = [['Date (IST)', 'User', 'Module', 'Record', 'Action', 'Field', 'Old value', 'New value'].map(csvCell).join(',')];
    for (const r of res.items) {
      const at = new Date(new Date(r.at).getTime() + 330 * 60_000).toISOString().slice(0, 19).replace('T', ' ');
      const base = [at, r.by, r.entityLabel, r.record, r.action];
      if (r.changes.length) for (const c of r.changes) lines.push([...base, c.field, show(c.from), show(c.to)].map(csvCell).join(','));
      else lines.push([...base, '', r.deleted ? show(r.deleted) : '', r.created ? show(r.created) : show(r.details)].map(csvCell).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
}

export const auditService = new AuditService();

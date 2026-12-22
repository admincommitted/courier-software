import { BadRequestError, NotFoundError } from '../../core/http';
import { childLogger } from '../../core/logger';
import { prisma, toJson } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEndOpt, istStartOpt } from '../../utils/dates';
import { settingOn } from '../../utils/db';
import type { AuthUser } from '../auth/auth.types';
import { invoicesService } from '../invoices/invoices.service';
import { customerSection } from '../masters/party-settings';
import { swOn } from '../notifications/switch-map';
import { type BillingSettings, billingSettings, lastClosedPeriod, todayIst } from './billing';
import type { BillingSettingsBody, DeletedQuery } from './billing.validation';

const log = childLogger('AutoInvoice');

/**
 * Billing cycle for auto invoice: the billing setting, else (for the customer
 * switch "Create auto invoice") the billing schedule or invoice cycle of the customer form.
 */
export function autoCycle(settings: unknown): BillingSettings['invoiceCycle'] {
  const cfg = billingSettings(settings);
  if (cfg.invoiceCycle !== 'NONE') return cfg.invoiceCycle;
  const map: Record<string, BillingSettings['invoiceCycle']> = { WEEKLY: 'WEEKLY', FORTNIGHT: 'FORTNIGHTLY', FORTNIGHTLY: 'FORTNIGHTLY', MONTHLY: 'MONTHLY' };
  const c = customerSection(settings, 'schedules').billing?.cycle ?? customerSection(settings, 'options').invoiceCycle;
  return (c && map[c]) || 'NONE';
}

type AutoResult = { customer: string; period?: string; invoiceNo?: string; skipped?: string; error?: string };
type Settings = { billing?: Record<string, unknown> & { lastAutoPeriod?: string } } & Record<string, unknown>;

/** Raises invoices on their own for customers set to auto invoice, once per closed period. */
export class AutoInvoiceService {
  private busy = false;

  async run(today = todayIst(), by?: AuthUser): Promise<AutoResult[]> {
    if (this.busy) return [];
    this.busy = true;
    try {
      const customers = (
        await prisma.customer.findMany({
          where: { active: true },
          select: { id: true, code: true, settings: true, billingCompanyId: true },
          orderBy: { code: 'asc' },
        })
      ).filter((c) => settingOn(c.settings, ['billing', 'autoInvoice']) || swOn(c.settings, 'create_auto_invoice'));
      const out: AutoResult[] = [];
      for (const c of customers) {
        const cfg = billingSettings(c.settings);
        const period = lastClosedPeriod(autoCycle(c.settings), today);
        if (!period) continue;
        const label = `${period.from} to ${period.to}`;
        const done = (c.settings as Settings | null)?.billing?.lastAutoPeriod;
        if (done === period.to) continue;
        try {
          const seriesId =
            cfg.seriesId ??
            (await prisma.invoiceSeries.findFirst({ where: { companyId: c.billingCompanyId ?? '-', active: true }, orderBy: { prefix: 'asc' }, select: { id: true } }))?.id;
          if (!seriesId) throw new Error('No active invoice series for the billing company');
          const user = by ?? ({ id: undefined, name: 'Auto invoice', permissions: ['*'], hubIds: [], customerId: null } as unknown as AuthUser);
          const inv = await invoicesService.create({ customerId: c.id, from: new Date(period.from), to: new Date(period.to), seriesId, invoiceDate: new Date(`${today}T00:00:00Z`) }, user);
          out.push({ customer: c.code, period: label, invoiceNo: inv.invoiceNo });
        } catch (e) {
          const msg = String((e as Error).message);
          if (/No unbilled shipments/.test(msg)) out.push({ customer: c.code, period: label, skipped: 'Nothing to bill' });
          else {
            out.push({ customer: c.code, period: label, error: msg });
            log.warn(`${c.code} ${label}: ${msg}`);
            continue; // try again next run
          }
        }
        // re-read: creating the invoice may have changed the settings
        const fresh = await prisma.customer.findUniqueOrThrow({ where: { id: c.id }, select: { settings: true } });
        const s = (fresh.settings as Settings | null) ?? {};
        await prisma.customer.update({ where: { id: c.id }, data: { settings: toJson({ ...s, billing: { ...(s.billing ?? {}), lastAutoPeriod: period.to } }) } });
      }
      return out;
    } finally {
      this.busy = false;
    }
  }
}

export const autoInvoiceService = new AutoInvoiceService();

/**
 * Hourly auto invoicing (AUTO_INVOICE_INTERVAL_MS, default 1 hour; AUTO_INVOICE_WORKER=false turns it off).
 * Returns the stop function.
 */
export function startAutoInvoiceJob(): () => void {
  if (process.env.AUTO_INVOICE_WORKER === 'false') return () => undefined;
  const every = Number(process.env.AUTO_INVOICE_INTERVAL_MS ?? 3_600_000);
  const timer = setInterval(() => void autoInvoiceService.run().catch((e) => log.error((e as Error).message)), every);
  timer.unref?.();
  return () => clearInterval(timer);
}

const RECORD_ACTIONS = ['cancel', 'delete', 'remove_awb', 'remove_bag'];
const ENTITY_LABEL: Record<string, string> = {
  shipment: 'AWB', invoice: 'Invoice', receipt: 'Receipt', note: 'Credit/Debit note', pickup: 'Pickup', purchase_bill: 'Purchase bill',
  vendor_payment: 'Vendor payment', bag: 'Bag', manifest: 'Manifest',
};

export type DeletedRow = { at: Date; type: string; entity: string; entityId: string; number: string; customer: string; action: string; reason: string; by: string };

/** Customer billing settings and the deleted / cancelled records report. */
export class BillingService {
  async settings(id: string) {
    const c = await prisma.customer.findUnique({ where: { id }, select: { settings: true, creditLimit: true, billingCompanyId: true } });
    if (!c) throw new NotFoundError('Customer not found');
    const series = await prisma.invoiceSeries.findMany({ where: { companyId: c.billingCompanyId ?? '-', active: true }, select: { id: true, prefix: true }, orderBy: { prefix: 'asc' } });
    const last = (c.settings as Settings | null)?.billing?.lastAutoPeriod ?? null;
    return { ...billingSettings(c.settings), creditLimit: c.creditLimit, series, lastAutoPeriod: last };
  }

  async save(id: string, b: BillingSettingsBody, u: AuthUser) {
    const c = await prisma.customer.findUnique({ where: { id }, select: { settings: true, billingCompanyId: true } });
    if (!c) throw new NotFoundError('Customer not found');
    if (b.autoInvoice && b.invoiceCycle === 'NONE') throw new BadRequestError('Pick an invoice cycle for auto invoice');
    if (b.seriesId) {
      const s = await prisma.invoiceSeries.findUnique({ where: { id: b.seriesId }, select: { companyId: true } });
      if (!s || s.companyId !== c.billingCompanyId) throw new BadRequestError("Invoice series doesn't belong to the customer's billing company");
    }
    const old = (c.settings as Settings | null) ?? {};
    await prisma.customer.update({ where: { id }, data: { settings: toJson({ ...old, billing: { ...(old.billing ?? {}), ...b } }) } });
    await audit(prisma, u.id, 'customer', id, 'billing_settings', b);
    return this.settings(id);
  }

  /** Cancelled / deleted / taken-out records with who did it and why (latest 2000). */
  async deleted(q: DeletedQuery): Promise<DeletedRow[]> {
    const logs = await prisma.auditLog.findMany({
      where: {
        action: { in: RECORD_ACTIONS },
        entity: q.entity || undefined,
        createdAt: { gte: istStartOpt(q.from), lte: istEndOpt(q.to) },
      },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    const ids = (entity: string) => [...new Set(logs.filter((l) => l.entity === entity).map((l) => l.entityId))];
    const none = Promise.resolve([]);
    const userIds = [...new Set(logs.map((l) => l.userId).filter((x): x is string => !!x))];
    // only the tables that have rows in this page are read
    const read = <T>(entity: string, find: (in_: string[]) => Promise<T[]>) => (ids(entity).length ? find(ids(entity)) : (none as Promise<T[]>));
    const [users, ships, invs, recs, notes, picks, bills, pays, bags, mans] = await Promise.all([
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : none,
      read('shipment', (i) => prisma.shipment.findMany({ where: { id: { in: i } }, select: { id: true, awbNo: true, customer: { select: { code: true } } } })),
      read('invoice', (i) => prisma.invoice.findMany({ where: { id: { in: i } }, select: { id: true, invoiceNo: true, customer: { select: { code: true } } } })),
      read('receipt', (i) => prisma.receipt.findMany({ where: { id: { in: i } }, select: { id: true, receiptNo: true, customer: { select: { code: true } } } })),
      read('note', (i) => prisma.customerNote.findMany({ where: { id: { in: i } }, select: { id: true, noteNo: true, customer: { select: { code: true } } } })),
      read('pickup', (i) => prisma.pickupRequest.findMany({ where: { id: { in: i } }, select: { id: true, pickupNo: true, customer: { select: { code: true } } } })),
      read('purchase_bill', (i) => prisma.purchaseBill.findMany({ where: { id: { in: i } }, select: { id: true, billNo: true } })),
      read('vendor_payment', (i) => prisma.vendorPayment.findMany({ where: { id: { in: i } }, select: { id: true, paymentNo: true } })),
      read('bag', (i) => prisma.bag.findMany({ where: { id: { in: i } }, select: { id: true, bagNo: true } })),
      read('manifest', (i) => prisma.manifest.findMany({ where: { id: { in: i } }, select: { id: true, manifestNo: true } })),
    ]);
    const names = new Map((users as { id: string; name: string }[]).map((x) => [x.id, x.name]));
    const ref = new Map<string, { no: string; customer?: string }>();
    ships.forEach((x) => ref.set(x.id, { no: x.awbNo, customer: x.customer.code }));
    invs.forEach((x) => ref.set(x.id, { no: x.invoiceNo, customer: x.customer.code }));
    recs.forEach((x) => ref.set(x.id, { no: x.receiptNo, customer: x.customer.code }));
    notes.forEach((x) => ref.set(x.id, { no: x.noteNo, customer: x.customer.code }));
    picks.forEach((x) => ref.set(x.id, { no: x.pickupNo, customer: x.customer.code }));
    bills.forEach((x) => ref.set(x.id, { no: x.billNo }));
    pays.forEach((x) => ref.set(x.id, { no: x.paymentNo }));
    bags.forEach((x) => ref.set(x.id, { no: x.bagNo }));
    mans.forEach((x) => ref.set(x.id, { no: x.manifestNo }));
    return logs.map((l) => {
      const d = (l.data as Record<string, unknown> | null) ?? {};
      const what = l.action === 'remove_awb' ? `AWB ${d.awbNo ?? ''} taken out` : l.action === 'remove_bag' ? `Bag ${d.bagNo ?? ''} taken out` : l.action === 'delete' ? 'Deleted' : 'Cancelled';
      return {
        at: l.createdAt,
        type: ENTITY_LABEL[l.entity] ?? l.entity,
        entity: l.entity,
        entityId: l.entityId,
        number: ref.get(l.entityId)?.no ?? '',
        customer: ref.get(l.entityId)?.customer ?? '',
        action: what,
        reason: typeof d.reason === 'string' ? d.reason : '',
        by: l.userId ? names.get(l.userId) ?? '' : 'System',
      };
    });
  }

  /** Rows of the deleted-records CSV (header first). */
  async deletedCsvRows(q: DeletedQuery): Promise<unknown[][]> {
    const rows = await this.deleted(q);
    return [
      ['Date & time (IST)', 'Type', 'Number', 'Customer', 'What', 'Reason', 'By'],
      ...rows.map((r) => [r.at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), r.type, r.number, r.customer, r.action, r.reason, r.by]),
    ];
  }
}

export const billingService = new BillingService();

import { BadRequestError, NotFoundError } from '../../core/http';
import { childLogger } from '../../core/logger';
import { Prisma, prisma, toJson } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istDay, istEnd, istStart } from '../../utils/dates';
import { settingOn } from '../../utils/db';
import { money } from '../../utils/money';
import { invoiceOutstanding } from '../accounts/accounts.service';
import type { AuthUser } from '../auth/auth.types';
import { customerSection } from '../masters/party-settings';
import type { Happening, NotifySettings } from './notifications.types';
import type { DashboardQuery, ListNotificationsQuery, NotifySettingsBody, TemplateUpdateBody } from './notifications.validation';
import { Provider, providersFromEnv, SendError } from './providers';
import { isEmail, MAX_ATTEMPTS, normalizePhone, orderedParams, placeholders, render, RETRY_MINUTES } from './render';
import { dueAt, Schedule } from './schedule';
import {
  customerSelect, fromAccounts, fromDailyChecks, fromDigests, fromPickups, fromShipmentChanges, istDate, istTime, link, nice, shipmentHappening, shipmentSelect, vendorPickupMails,
} from './sources';
import { switchesFor, switchesSaved, swOn, SWITCHED_COMBOS } from './switch-map';
import { Channel, DEFAULT_TEMPLATES, EVENT_TEXT, EVENT_VARS, EVENTS, EventKey, Recipient, TRACKING_EVENTS } from './templates';

export type { Happening } from './notifications.types';

type Template = Prisma.NotificationTemplateGetPayload<object>;
type OutboxRow = Prisma.NotificationCreateManyInput;

const log = childLogger('notifications');

const LOOKBACK_MS = 10_000; // re-read a little behind the cursor; dedupe keeps it safe
const BATCH = 50;
/** SQL Server takes at most 2100 parameters per statement: long IN lists are read in chunks. */
const IN_CHUNK = 1000;
const DAY_MS = 86_400_000;
const CHANNELS: Channel[] = ['EMAIL', 'SMS', 'WHATSAPP'];
const NOTIFY_STATUSES = ['QUEUED', 'SENT', 'FAILED', 'SKIPPED'] as const;

/** The Monday 10:00 IST (04:30 UTC) inside (since, until], if any. */
export function weeklyMoment(since: Date, until: Date): Date | null {
  const t = new Date(until);
  t.setUTCHours(4, 30, 0, 0);
  const back = (t.getUTCDay() + 6) % 7; // days since Monday
  t.setUTCDate(t.getUTCDate() - back);
  if (t > until) t.setUTCDate(t.getUTCDate() - 7);
  return t > since ? t : null;
}

const BOOKING_DOC_SWITCHES = [
  'customer_booking_email_with_attachment', 'shipper_booking_with_attachment_email', 'consignee_booking_email_with_attachment',
  'send_booking_whatsapp_with_attachment_customer', 'send_booking_whatsapp_with_attachment_shipper', 'send_booking_whatsapp_with_attachment_consignee',
  'send_awb_pdf_on_whatsapp_to_customer', 'send_awb_pdf_on_whatsapp_to_shipper', 'send_awb_pdf_on_whatsapp_to_consignee',
];
const DOCKET_PDF_SWITCHES = ['customer_docket_pdf_email', 'shipper_docket_pdf_email', 'consignee_docket_pdf_email'];

/**
 * The hand-written defaults plus a starting text for every channel / recipient
 * that a customer switch can send (off until a switch or staff turns it on).
 */
export function allDefaultTemplates() {
  const have = new Set(DEFAULT_TEMPLATES.map((t) => `${t.event}|${t.channel}|${t.recipient}`));
  const extra = SWITCHED_COMBOS.filter(([e, c, r]) => !have.has(`${e}|${c}|${r}`)).map(([event, channel, recipient]) => {
    const t = EVENT_TEXT[event];
    const hello = recipient === 'CUSTOMER' ? 'Dear {{customerName}},' : 'Hello,';
    return channel === 'EMAIL'
      ? { event, channel, recipient, active: false, subject: t.subject, body: `${hello}\n\n${t.body}\n\nRegards,\n{{companyName}}` }
      : { event, channel, recipient, active: false, body: t.short };
  });
  return [...DEFAULT_TEMPLATES, ...extra];
}

/**
 * Whether this template goes out for this happening: a customer's switches
 * decide the alerts they govern (once the customer has saved switches);
 * everything else follows the template's own on / off.
 */
export function wanted(h: Pick<Happening, 'event' | 'customer' | 'channels' | 'recipients' | 'skip' | 'switchKeys' | 'bypass'>, t: { channel: string; recipient: string; active: boolean }): boolean {
  if (h.channels && !h.channels.includes(t.channel as Channel)) return false;
  if (h.recipients && !h.recipients.includes(t.recipient as Recipient)) return false;
  if (h.skip?.includes(`${t.channel}:${t.recipient}`)) return false;
  if (h.bypass) return true;
  const governed = switchesFor(h.event, t.channel, t.recipient);
  const st = h.customer?.settings;
  if (!governed.length || !switchesSaved(st)) return t.active;
  const keys = h.switchKeys ? governed.filter((k) => h.switchKeys!.includes(k)) : governed;
  return keys.some((k) => swOn(st, k));
}

export function isMuted(settings: unknown, event: string, channel: string): boolean {
  const off = ((settings as { notify?: NotifySettings } | null)?.notify?.off ?? []).map((s) => s.toUpperCase());
  return off.includes(channel) || off.includes(event) || off.includes(`${event}:${channel}`);
}

const templateKey = (t: { event: string; channel: string; recipient: string }) => `${t.event}|${t.channel}|${t.recipient}`;
const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === 'P2002';

function chunks<T>(list: T[], size = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export class NotificationsService {
  /** Configured senders; replaceable in tests. */
  providers: Partial<Record<Channel, Provider>> = providersFromEnv();
  private busy = false;
  private templatesReady?: Promise<unknown>;

  /** Adds the default templates once per process, before the first scan or template list (jobs on or off). */
  ready() {
    this.templatesReady ??= this.ensureTemplates().catch((err) => {
      this.templatesReady = undefined; // try again next time
      throw err;
    });
    return this.templatesReady;
  }

  /** Adds any missing default template; never overwrites staff edits. */
  async ensureTemplates() {
    const data = allDefaultTemplates().map((t) => ({ ...t, subject: t.subject ?? null }));
    const have = new Set((await prisma.notificationTemplate.findMany({ select: { event: true, channel: true, recipient: true } })).map(templateKey));
    const fresh = unique(data, templateKey).filter((t) => !have.has(templateKey(t)));
    if (!fresh.length) return { count: 0 };
    try {
      return await prisma.notificationTemplate.createMany({ data: fresh });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      return this.createOneByOne(fresh, (d) => prisma.notificationTemplate.create({ data: d }));
    }
  }

  /** One scan + send round of the background job; never runs twice at once. */
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.scan();
      await this.dispatch();
    } catch (err) {
      log.error({ err }, `Alert run failed: ${(err as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  // ---------- scanning: turn new records into queued messages ----------

  /** Reads what happened since the last run and queues messages. Returns how many were queued. */
  async scan(): Promise<number> {
    await this.ready();
    const now = new Date();
    const cursors = new Map((await prisma.notificationCursor.findMany()).map((c) => [c.key, c.at]));
    const ctx = this.ctx;
    const sources: [string, (since: Date, until: Date) => Promise<Happening[]>][] = [
      ['tracking', (a, b) => this.fromTracking(a, b)],
      ['invoice', (a, b) => this.fromInvoices(a, b)],
      ['receipt', (a, b) => this.fromReceipts(a, b)],
      ['ticket', (a, b) => this.fromTickets(a, b)],
      ['wallet', (a, b) => this.fromWallet(a, b)],
      ['outstanding', (a, b) => this.fromOutstanding(a, b)],
      ['pickup', (a, b) => fromPickups(ctx, a, b)],
      ['awb-change', (a, b) => fromShipmentChanges(ctx, a, b)],
      ['accounts', (a, b) => fromAccounts(ctx, a, b)],
      ['daily-check', (a, b) => fromDailyChecks(ctx, a, b)],
      ['digest', (a, b) => fromDigests(ctx, a, b)],
    ];
    // Inactive templates too: a customer switch can send one that is off for everybody else.
    const templates = await prisma.notificationTemplate.findMany();
    let queued = 0;
    for (const [key, read] of sources) {
      const at = cursors.get(key);
      // First run starts from now: no flood of old alerts.
      if (at) queued += await this.queue(await read(new Date(at.getTime() - LOOKBACK_MS), now), templates);
      await this.moveCursor(key, now);
    }
    // Vendor pickup emails: the vendor form's own text, sent by the vendor switches.
    const vat = cursors.get('vendor-pickup');
    if (vat) queued += await this.insert(this.providers.EMAIL ? await vendorPickupMails(ctx, new Date(vat.getTime() - LOOKBACK_MS), now) : []);
    await this.moveCursor('vendor-pickup', now);
    return queued;
  }

  private moveCursor(key: string, at: Date) {
    return prisma.notificationCursor.upsert({ where: { key }, create: { key, at }, update: { at } });
  }

  private get ctx() {
    return { prisma, company: () => this.companyFallback() };
  }

  private async companyFallback() {
    return (await prisma.company.findFirst({ where: { active: true }, orderBy: { code: 'asc' }, select: { name: true } }))?.name ?? '';
  }

  private async fromTracking(since: Date, until: Date): Promise<Happening[]> {
    const [events, fallback] = await Promise.all([
      prisma.trackingEvent.findMany({
        where: { createdAt: { gt: since, lte: until } },
        orderBy: { createdAt: 'asc' },
        take: 5000,
        include: {
          shipment: { select: { ...shipmentSelect, drsItems: { where: { otp: { not: null }, result: 'PENDING' }, select: { id: true, otp: true }, orderBy: { id: 'desc' }, take: 1 } } },
        },
      }),
      this.companyFallback(),
    ]);
    const out: Happening[] = [];
    for (const e of events) {
      const s = e.shipment;
      if (s.status === 'CANCELLED') continue;
      const st = s.customer.settings;
      const extra = { status: nice(e.code), update: e.description, location: e.location ?? '', eventTime: istTime(e.eventAt) };
      const event = TRACKING_EVENTS[e.code];
      if (event) {
        // "Do not send hold AWB email to customer"
        const skip = e.code === 'ON_HOLD' && swOn(st, 'do_not_send_hold_awb_email_to_customer') ? ['EMAIL:CUSTOMER'] : undefined;
        // One alert per AWB per event, even if a carrier sends the same status twice.
        out.push(shipmentHappening(event, `${event}:${s.id}`, s, fallback, extra, { skip }));
        if (event === 'AWB_BOOKED') {
          // AWB PDF at booking: "with attachment" / WhatsApp PDF switches always; the AWB PDF email
          // switches only when "AWB PDF email: automatic" is on (manual ones go from the AWB page).
          const auto = swOn(st, 'automatic_docket_pdf_email');
          out.push(shipmentHappening('AWB_DOCUMENTS', `AWB_DOCUMENTS:${s.id}`, s, fallback, extra, {
            switchKeys: [...BOOKING_DOC_SWITCHES, ...(auto ? DOCKET_PDF_SWITCHES : [])],
          }));
          // Default (contract) charges at booking, unless "Don't send extra charge email for default charges".
          if (Number(s.otherCharges) > 0 && swOn(st, 'extra_charge_email') && !swOn(st, 'dont_send_default_charge_mail')) {
            out.push(shipmentHappening('EXTRA_CHARGES', `EXTRA_CHARGES:booking:${s.id}`, s, fallback, { ...extra, charges: `charges at booking Rs ${Number(s.otherCharges).toFixed(2)}`, amount: Number(s.otherCharges).toFixed(2) }));
          }
        }
        const drs = s.drsItems[0];
        if (event === 'OUT_FOR_DELIVERY' && drs?.otp) out.push(shipmentHappening('DELIVERY_OTP', `DELIVERY_OTP:${drs.id}`, s, fallback, { ...extra, otp: drs.otp }));
      }
      // "Send tracking email to customer": every tracking update.
      if (swOn(st, 'tracking_email_sent_per_import_to_customer') && e.code !== 'BOOKED') out.push(shipmentHappening('TRACKING_UPDATE', `TRACKING_UPDATE:${e.id}`, s, fallback, extra));
    }
    return out;
  }

  /** Staff "Email AWB PDF" on the AWB page (customer switch "AWB PDF email: manual"). */
  async sendAwbPdf(shipmentId: string, recipients: Recipient[]) {
    const s = await prisma.shipment.findUnique({ where: { id: shipmentId }, select: shipmentSelect });
    if (!s) throw new NotFoundError('Shipment not found');
    if (!swOn(s.customer.settings, 'manual_docket_pdf_email')) throw new BadRequestError('Switch on "AWB PDF email: manual" for this customer first');
    if (!this.providers.EMAIL) throw new BadRequestError('Email alerts are switched off on the server');
    const [fallback, templates] = await Promise.all([
      this.companyFallback(),
      prisma.notificationTemplate.findMany({ where: { event: 'AWB_DOCUMENTS', channel: 'EMAIL' } }),
    ]);
    const h = shipmentHappening('AWB_DOCUMENTS', `AWB_DOCUMENTS:manual:${s.id}:${Date.now()}`, s, fallback, {}, { channels: ['EMAIL'], recipients, bypass: true });
    const queued = await this.queue([h], templates);
    if (!queued) throw new BadRequestError('No email address on file for the chosen people');
    await this.dispatch();
    return { queued };
  }

  private async fromInvoices(since: Date, until: Date): Promise<Happening[]> {
    const list = await prisma.invoice.findMany({
      where: { createdAt: { gt: since, lte: until }, status: 'FINAL' },
      select: { id: true, invoiceNo: true, invoiceDate: true, periodFrom: true, periodTo: true, taxableAmount: true, total: true, company: { select: { name: true } }, customer: { select: customerSelect }, _count: { select: { shipments: true } } },
    });
    return list.map((i) => ({
      event: 'INVOICE_RAISED' as const,
      key: `INVOICE_RAISED:${i.id}`,
      customer: i.customer,
      vars: {
        invoiceNo: i.invoiceNo, invoiceDate: istDate(i.invoiceDate), periodFrom: istDate(i.periodFrom), periodTo: istDate(i.periodTo), awbCount: i._count.shipments,
        taxable: money(i.taxableAmount).toFixed(2), amount: money(i.total).toFixed(2), customerName: i.customer.name, companyName: i.company.name,
      },
    }));
  }

  private async fromReceipts(since: Date, until: Date): Promise<Happening[]> {
    const list = await prisma.receipt.findMany({
      where: { createdAt: { gt: since, lte: until }, status: 'ACTIVE' },
      select: { id: true, receiptNo: true, receiptDate: true, amount: true, tdsAmount: true, mode: true, reference: true, company: { select: { name: true } }, customer: { select: customerSelect }, _count: { select: { allocations: true } } },
    });
    return list.map((r) => ({
      event: 'PAYMENT_RECEIVED' as const,
      key: `PAYMENT_RECEIVED:${r.id}`,
      customer: r.customer,
      // Misc (on-account) receipt: no invoice adjusted against it.
      skip: !r._count.allocations && swOn(r.customer.settings, 'dont_send_email_after_misc_receipt_creation') ? ['EMAIL:CUSTOMER'] : undefined,
      vars: {
        receiptNo: r.receiptNo, date: istDate(r.receiptDate), amount: money(r.amount).toFixed(2), tds: money(r.tdsAmount).toFixed(2), mode: r.mode, reference: r.reference ?? '',
        customerName: r.customer.name, companyName: r.company.name,
      },
    }));
  }

  private async fromWallet(since: Date, until: Date): Promise<Happening[]> {
    const list = await prisma.walletTxn.findMany({
      where: { createdAt: { gt: since, lte: until }, lowAlert: true },
      select: { id: true, awbNo: true, balanceAfter: true, customer: { select: { ...customerSelect, walletLowAlert: true } } },
    });
    const fallback = list.some((t) => !t.customer.billingCompany) ? await this.companyFallback() : '';
    return list.map((t) => ({
      event: 'WALLET_LOW' as const,
      key: `WALLET_LOW:${t.id}`,
      customer: t.customer,
      vars: { balance: money(t.balanceAfter).toFixed(2), lowAlert: money(t.customer.walletLowAlert).toFixed(2), awbNo: t.awbNo ?? '', customerName: t.customer.name, companyName: t.customer.billingCompany?.name ?? fallback },
    }));
  }

  /**
   * Outstanding statement / ledger. Email: billing setting "email outstanding" or the
   * switches "Send outstanding email" / "Send AWB-wise ledger email"; SMS and WhatsApp:
   * their switches. Each channel runs on the customer's own schedule, Monday 10:00
   * India time when none is set. Only customers who owe something get it.
   */
  private async fromOutstanding(since: Date, until: Date): Promise<Happening[]> {
    const customers = await prisma.customer.findMany({ where: { active: true }, select: customerSelect });
    const runs: { c: (typeof customers)[number]; ch: Channel; at: Date }[] = [];
    for (const c of customers) {
      const st = c.settings;
      const sch = customerSection(st, 'schedules');
      const plan: [Channel, boolean, Schedule | undefined][] = [
        ['EMAIL', settingOn(st, ['billing', 'emailOutstanding']) || swOn(st, 'send_outstanding_email') || swOn(st, 'send_awbwise_ledger_email'), sch.outstandingEmail as Schedule],
        ['SMS', swOn(st, 'customer_outstanding_sms'), sch.outstandingSms as Schedule],
        ['WHATSAPP', swOn(st, 'customer_outstanding_whatsapp_to_customer') || swOn(st, 'send_ledger_on_whatsapp'), sch.outstandingWhatsapp as Schedule],
      ];
      for (const [ch, want, sc] of plan) {
        const at = want ? dueAt(sc, since, until) : null;
        if (at) runs.push({ c, ch, at });
      }
    }
    if (!runs.length) return [];
    const ids = [...new Set(runs.map((r) => r.c.id))];
    const [outstanding, fallback, receipts] = await Promise.all([
      invoiceOutstanding(prisma, { customerId: { in: ids } }),
      this.companyFallback(),
      // On-account (not adjusted) receipts, shown unless "Don't send misc include email daily".
      prisma.receipt.findMany({ where: { customerId: { in: ids }, status: 'ACTIVE' }, select: { customerId: true, amount: true, allocations: { select: { amount: true } } } }),
    ]);
    const open = outstanding.filter((i) => i.outstanding.gt(0));
    return runs.flatMap(({ c, ch, at }) => {
      const mine = open.filter((i) => i.customerId === c.id);
      if (!mine.length) return [];
      const total = mine.reduce((s, i) => s.add(i.outstanding), money(0));
      const oldest = mine[0];
      const onAccount = receipts.filter((r) => r.customerId === c.id).reduce((s, r) => s.add(money(r.amount).sub(r.allocations.reduce((t, a) => t.add(a.amount), money(0)))), money(0));
      const misc = onAccount.gt(0) && !swOn(c.settings, 'dont_send_misc_include_email_to_customer_daily') ? `\nOn-account receipts not yet adjusted: Rs ${onAccount.toFixed(2)}` : '';
      const ledger = swOn(c.settings, ch === 'EMAIL' ? 'send_awbwise_ledger_email' : 'send_ledger_on_whatsapp');
      const from = new Date(at.getTime() - 61 * DAY_MS).toISOString().slice(0, 10);
      return [{
        event: 'OUTSTANDING_STATEMENT' as const,
        key: `OUTSTANDING_STATEMENT:${c.id}:${ch}:${at.toISOString()}`,
        customer: c,
        channels: [ch],
        vars: {
          asOn: istDate(at), outstanding: total.toFixed(2), invoiceCount: mine.length, oldestInvoice: oldest.invoiceNo,
          oldestDays: Math.floor((at.getTime() - oldest.invoiceDate.getTime()) / DAY_MS),
          invoiceList: mine.slice(0, 30).map((i) => `${i.invoiceNo}  ${istDate(i.invoiceDate)}  Rs ${i.outstanding.toFixed(2)}`).join('\n') + misc,
          ledgerUrl: ledger ? link({ k: 'ledger', i: c.id, f: from, t: at.toISOString().slice(0, 10) }) : '',
          customerName: c.name, companyName: c.billingCompany?.name ?? fallback,
        },
      }];
    });
  }

  private async fromTickets(since: Date, until: Date): Promise<Happening[]> {
    const window = { gt: since, lte: until };
    const ticketSelect = {
      id: true, ticketNo: true, subject: true, resolution: true, contactEmail: true, contactPhone: true, status: true,
      shipment: { select: { awbNo: true } }, customer: { select: customerSelect },
    } as const;
    const [opened, resolved, replies, fallback] = await Promise.all([
      prisma.ticket.findMany({ where: { createdAt: window }, select: ticketSelect }),
      prisma.ticket.findMany({ where: { resolvedAt: window, status: { in: ['RESOLVED', 'CLOSED'] } }, select: ticketSelect }),
      // Staff replies the customer can see (not internal notes, not status lines, not the customer's own messages).
      prisma.ticketComment.findMany({ where: { createdAt: window, internal: false, system: false }, select: { id: true, body: true, userId: true, userName: true, ticket: { select: ticketSelect } } }),
      this.companyFallback(),
    ]);
    const authorIds = [...new Set(replies.map((r) => r.userId).filter((x): x is string => !!x))];
    const authors = new Map(
      (authorIds.length ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, customerId: true } }) : []).map((u) => [u.id, u.customerId]),
    );
    const base = (t: (typeof opened)[number]) => ({
      customer: t.customer,
      contact: { email: t.contactEmail, phone: t.contactPhone },
      vars: { ticketNo: t.ticketNo, subject: t.subject, awbNo: t.shipment ? `for AWB ${t.shipment.awbNo}` : '', customerName: t.customer?.name ?? '', companyName: t.customer?.billingCompany?.name ?? fallback },
    });
    return [
      ...opened.map((t) => ({ event: 'TICKET_OPENED' as const, key: `TICKET_OPENED:${t.id}`, ...base(t) })),
      ...resolved.map((t) => ({ event: 'TICKET_RESOLVED' as const, key: `TICKET_RESOLVED:${t.id}`, ...base(t), vars: { ...base(t).vars, resolution: t.resolution ?? '' } })),
      ...replies
        .filter((c) => c.userId && authors.get(c.userId) === null)
        .map((c) => ({ event: 'TICKET_REPLY' as const, key: `TICKET_REPLY:${c.id}`, ...base(c.ticket), vars: { ...base(c.ticket).vars, reply: c.body, staffName: c.userName ?? 'Our team' } })),
    ];
  }

  /** Where a message for this recipient and channel goes; null when we have no usable address. */
  private address(h: Happening, recipient: Recipient, channel: Channel): { to: string | null; raw: string | null } {
    const notify = (h.customer?.settings as { notify?: NotifySettings } | null)?.notify;
    let email: string | null | undefined;
    let phone: string | null | undefined;
    let country = 'IN';
    if (recipient === 'CUSTOMER') {
      email = h.contact?.email || notify?.email || h.customer?.email;
      phone = h.contact?.phone || notify?.phone || h.customer?.phone;
    } else {
      const a = recipient === 'CONSIGNEE' ? h.consignee : h.shipper;
      email = a?.email;
      phone = a?.phone;
      country = a?.country ?? 'IN';
    }
    if (channel === 'EMAIL') {
      const raw = email?.trim() || null;
      const ok = raw?.split(/[,;]/).map((s) => s.trim()).filter(isEmail) ?? [];
      return { raw, to: ok.length ? ok.join(', ') : null };
    }
    const raw = phone?.trim() || null;
    return { raw, to: normalizePhone(raw, country) };
  }

  private async queue(happenings: Happening[], templates: Template[]): Promise<number> {
    const byEvent = new Map<string, Template[]>();
    for (const t of templates) byEvent.set(t.event, [...(byEvent.get(t.event) ?? []), t]);
    const rows: OutboxRow[] = [];
    for (const h of happenings) {
      for (const t of byEvent.get(h.event) ?? []) {
        const channel = t.channel as Channel;
        if (!this.providers[channel]) continue; // channel switched off
        if (t.recipient !== 'CUSTOMER' && !(t.recipient === 'SHIPPER' ? h.shipper : h.consignee)) continue;
        if (!wanted(h, t)) continue;
        if (h.customer && isMuted(h.customer.settings, h.event, channel)) continue;
        const { to, raw } = this.address(h, t.recipient as Recipient, channel);
        if (!to && !raw) continue; // nothing on file: nothing to report
        const body = render(t.body, h.vars);
        rows.push({
          event: h.event, channel, recipient: t.recipient, to: to ?? raw!, subject: t.subject ? render(t.subject, h.vars) : null, body,
          params: toJson(orderedParams(t.body, h.vars)), templateId: t.id, shipmentId: h.shipmentId ?? null, customerId: h.customer?.id ?? null,
          dedupeKey: `${h.key}:${t.id}`,
          ...(to ? {} : { status: 'SKIPPED', error: channel === 'EMAIL' ? 'Email address is not valid' : 'Phone number has no country code or is not a mobile number' }),
        });
      }
    }
    return this.insert(rows);
  }

  /** Adds outbox rows, skipping ones already there (same dedupe key). SQL Server has no "skip duplicates". */
  private async insert(rows: OutboxRow[]): Promise<number> {
    const fresh = unique(rows, (r) => r.dedupeKey);
    if (!fresh.length) return 0;
    const have = new Set<string>();
    for (const keys of chunks(fresh.map((r) => r.dedupeKey))) {
      for (const n of await prisma.notification.findMany({ where: { dedupeKey: { in: keys } }, select: { dedupeKey: true } })) have.add(n.dedupeKey);
    }
    const data = fresh.filter((r) => !have.has(r.dedupeKey));
    if (!data.length) return 0;
    try {
      return (await prisma.notification.createMany({ data })).count;
    } catch (e) {
      // Another server queued some of them in between: add the rest one by one.
      if (!isUniqueViolation(e)) throw e;
      return (await this.createOneByOne(data, (d) => prisma.notification.create({ data: d, select: { id: true } }))).count;
    }
  }

  /** Creates rows one at a time, leaving out the ones that already exist (unique key). */
  private async createOneByOne<T>(data: T[], create: (d: T) => Promise<unknown>): Promise<{ count: number }> {
    let count = 0;
    for (const d of data) {
      try {
        await create(d);
        count += 1;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    return { count };
  }

  // ---------- sending ----------

  /** Sends what is due. Returns counts. */
  async dispatch() {
    const due = await prisma.notification.findMany({ where: { status: 'QUEUED', nextAttemptAt: { lte: new Date() } }, orderBy: { createdAt: 'asc' }, take: BATCH });
    const result = { sent: 0, failed: 0, retry: 0 };
    const templateIds = [...new Set(due.map((n) => n.templateId).filter((x): x is string => !!x))];
    const providerIds = new Map(
      (templateIds.length ? await prisma.notificationTemplate.findMany({ where: { id: { in: templateIds } }, select: { id: true, providerTemplateId: true } }) : []).map((t) => [t.id, t.providerTemplateId]),
    );
    for (const n of due) {
      // Claim it so a second server does not send it too.
      const claim = await prisma.notification.updateMany({ where: { id: n.id, status: 'QUEUED', nextAttemptAt: n.nextAttemptAt }, data: { nextAttemptAt: new Date(Date.now() + 10 * 60_000) } });
      if (claim.count !== 1) continue;
      const outcome = await this.sendOne(n, n.templateId ? providerIds.get(n.templateId) ?? null : null);
      result[outcome] += 1;
    }
    return result;
  }

  private async sendOne(
    n: { id: string; channel: string; to: string; subject: string | null; body: string; params: unknown; attempts: number },
    providerTemplateId: string | null,
  ): Promise<'sent' | 'failed' | 'retry'> {
    const provider = this.providers[n.channel as Channel];
    if (!provider) {
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'SKIPPED', error: `${n.channel} alerts are switched off` } });
      return 'failed';
    }
    const attempts = n.attempts + 1;
    try {
      const r = await provider.send({ to: n.to, subject: n.subject, body: n.body, params: (n.params as string[] | null) ?? [], providerTemplateId });
      await prisma.notification.update({ where: { id: n.id }, data: { status: 'SENT', sentAt: new Date(), attempts, providerRef: r.ref.slice(0, 200), error: provider.testMode ? 'Test mode: not actually sent' : null } });
      return 'sent';
    } catch (e) {
      const err = e instanceof SendError ? e : new SendError((e as Error).message);
      const giveUp = err.permanent || attempts >= MAX_ATTEMPTS;
      await prisma.notification.update({
        where: { id: n.id },
        data: giveUp
          ? { status: 'FAILED', attempts, error: err.message.slice(0, 500) }
          : { status: 'QUEUED', attempts, error: err.message.slice(0, 500), nextAttemptAt: new Date(Date.now() + RETRY_MINUTES[attempts - 1] * 60_000) },
      });
      if (giveUp) log.warn({ notificationId: n.id, channel: n.channel }, `Alert not sent: ${err.message}`);
      return giveUp ? 'failed' : 'retry';
    }
  }

  /** Runs the scanner and sender now instead of waiting for the next round. */
  async runNow() {
    const queued = await this.scan();
    return { queued, ...(await this.dispatch()) };
  }

  /** Puts a failed message back in the queue (after fixing the template or the provider). */
  async retry(id: string, user: AuthUser) {
    const n = await prisma.notification.findUnique({ where: { id }, select: { id: true, status: true, channel: true } });
    if (!n) throw new NotFoundError('Message not found');
    if (n.status === 'SKIPPED') throw new BadRequestError('This message was skipped because the address is not usable. Correct the customer or AWB contact; the next update will use it.');
    if (n.status !== 'FAILED') throw new BadRequestError('Only failed messages can be sent again');
    if (!this.providers[n.channel as Channel]) throw new BadRequestError(`${n.channel} alerts are switched off on the server`);
    await audit(prisma, user.id, 'notification', id, 'retry', { previous: n.status });
    return prisma.notification.update({ where: { id }, data: { status: 'QUEUED', attempts: 0, nextAttemptAt: new Date(), error: null } });
  }

  /** Sends one sample of a template right away to an address staff type in. */
  async test(templateId: string, to: string, user: AuthUser) {
    const t = await prisma.notificationTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new NotFoundError('Template not found');
    const channel = t.channel as Channel;
    const provider = this.providers[channel];
    if (!provider) throw new BadRequestError(`${channel} alerts are switched off on the server`);
    const address = channel === 'EMAIL' ? (isEmail(to) ? to.trim() : null) : normalizePhone(to);
    if (!address) throw new BadRequestError(channel === 'EMAIL' ? 'Enter a valid email' : 'Enter a mobile number (10 digits for India, or with +country code)');
    const vars = Object.fromEntries(EVENT_VARS[t.event as EventKey].map((k) => [k, `[${k}]`]));
    try {
      const r = await provider.send({ to: address, subject: t.subject ? render(t.subject, vars) : null, body: render(t.body, vars), params: orderedParams(t.body, vars), providerTemplateId: t.providerTemplateId });
      await audit(prisma, user.id, 'notification_template', t.id, 'test', { channel });
      return { ok: true, testMode: provider.testMode, ref: r.ref };
    } catch (e) {
      throw new BadRequestError((e as Error).message);
    }
  }

  /** Which senders are on (from .env). */
  channels() {
    return CHANNELS.map((c) => {
      const p = this.providers[c];
      return { channel: c, on: !!p, driver: p?.name ?? 'off', testMode: p?.testMode ?? false };
    });
  }

  // ---------- admin screens ----------

  async status() {
    const since = new Date(Date.now() - DAY_MS);
    const counts = await prisma.notification.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true });
    return { channels: this.channels(), last24h: Object.fromEntries(counts.map((c) => [c.status, c._count])) };
  }

  /**
   * ITD notifications dashboard: counts per channel and status for a period
   * (today, last 7 / 30 days, this month, or from / to), by event and by day.
   */
  async dashboard(q: DashboardQuery) {
    const today = istDay(new Date());
    const from =
      q.period === 'custom' ? (q.from ?? today) :
      q.period === '7d' ? new Date(today.getTime() - 6 * DAY_MS) :
      q.period === '30d' ? new Date(today.getTime() - 29 * DAY_MS) :
      q.period === 'month' ? new Date(today.toISOString().slice(0, 8) + '01T00:00:00Z') : today;
    const to = q.period === 'custom' ? (q.to ?? today) : today;
    if (to < from) throw new BadRequestError('To date is before from date');
    if (to.getTime() - from.getTime() > 366 * DAY_MS) throw new BadRequestError('Pick at most one year');
    const where = { createdAt: { gte: istStart(from), lte: istEnd(to) } };
    const [byChannel, byEvent, rows] = await Promise.all([
      prisma.notification.groupBy({ by: ['channel', 'status'], where, _count: true }),
      prisma.notification.groupBy({ by: ['event', 'channel'], where, _count: true }),
      prisma.notification.findMany({ where, select: { createdAt: true, status: true } }),
    ]);
    const empty = () => Object.fromEntries([...NOTIFY_STATUSES.map((st) => [st, 0]), ['total', 0]]) as Record<string, number>;
    const channels = Object.fromEntries(CHANNELS.map((c) => [c, empty()]));
    for (const r of byChannel) {
      channels[r.channel][r.status] += r._count;
      channels[r.channel].total += r._count;
    }
    const events: Record<string, Record<string, number>> = {};
    for (const r of byEvent) {
      const e = (events[r.event] ??= { EMAIL: 0, SMS: 0, WHATSAPP: 0, total: 0 });
      e[r.channel] += r._count;
      e.total += r._count;
    }
    const days: Record<string, Record<string, number>> = {};
    for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) days[new Date(t).toISOString().slice(0, 10)] = empty();
    for (const r of rows) {
      const d = days[istDay(r.createdAt).toISOString().slice(0, 10)];
      if (d) { d[r.status] += 1; d.total += 1; }
    }
    const labels = EVENTS as Record<string, { label?: string }>;
    return {
      from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10),
      channels,
      events: Object.entries(events).map(([event, c]) => ({ event, label: labels[event]?.label ?? event, ...c }) as { event: string; label: string; total: number } & Record<string, unknown>).sort((a, b) => b.total - a.total),
      days: Object.entries(days).map(([date, c]) => ({ date, ...c })),
    };
  }

  async templates() {
    await this.ready();
    const list = await prisma.notificationTemplate.findMany();
    const order = Object.keys(EVENTS);
    list.sort((a, b) => order.indexOf(a.event) - order.indexOf(b.event) || a.channel.localeCompare(b.channel) || a.recipient.localeCompare(b.recipient));
    return { events: Object.fromEntries(Object.entries(EVENTS).map(([k, v]) => [k, { ...v, vars: EVENT_VARS[k as EventKey] }])), templates: list };
  }

  async updateTemplate(id: string, b: TemplateUpdateBody, user: AuthUser) {
    const t = await prisma.notificationTemplate.findUnique({ where: { id } });
    if (!t) throw new NotFoundError('Template not found');
    const allowed = EVENT_VARS[t.event as EventKey];
    const unknown = [...placeholders(b.body ?? t.body), ...placeholders(b.subject ?? t.subject ?? '')].filter((p) => !allowed.includes(p));
    if (unknown.length) throw new BadRequestError(`Unknown placeholder: ${[...new Set(unknown)].map((p) => `{{${p}}}`).join(', ')}`);
    if (t.channel === 'SMS' && (b.body ?? t.body).length > 480) throw new BadRequestError('SMS text is too long (keep it under 480 characters)');
    const updated = await prisma.notificationTemplate.update({ where: { id }, data: { ...b, updatedById: user.id } });
    await audit(prisma, user.id, 'notification_template', id, 'update', b);
    return updated;
  }

  async list(q: ListNotificationsQuery) {
    const awbIds = q.q ? (await prisma.shipment.findMany({ where: { awbNo: { contains: q.q } }, select: { id: true }, take: 50 })).map((s) => s.id) : [];
    const where: Prisma.NotificationWhereInput = {
      status: q.status, channel: q.channel, event: q.event, shipmentId: q.shipmentId, customerId: q.customerId,
      OR: q.q ? [{ to: { contains: q.q } }, { shipmentId: { in: awbIds } }] : undefined,
    };
    const [items, total] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, omit: { params: true, dedupeKey: true } }),
      prisma.notification.count({ where }),
    ]);
    const shipmentIds = [...new Set(items.map((i) => i.shipmentId).filter((x): x is string => !!x))];
    const ships = new Map((shipmentIds.length ? await prisma.shipment.findMany({ where: { id: { in: shipmentIds } }, select: { id: true, awbNo: true } }) : []).map((s) => [s.id, s.awbNo]));
    return { items: items.map((n) => ({ ...n, awbNo: n.shipmentId ? ships.get(n.shipmentId) ?? null : null })), total, page: q.page, pageSize: q.pageSize };
  }

  // A customer's own alert settings: extra email / mobile and what to switch off.
  async customerSettings(customerId: string) {
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { email: true, phone: true, settings: true } });
    if (!c) throw new NotFoundError('Customer not found');
    const n: NotifySettings = (c.settings as { notify?: NotifySettings } | null)?.notify ?? {};
    return { defaultEmail: c.email, defaultPhone: c.phone, email: n.email ?? '', phone: n.phone ?? '', off: n.off ?? [] };
  }

  async setCustomerSettings(customerId: string, b: NotifySettingsBody, user: AuthUser) {
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { settings: true } });
    if (!c) throw new NotFoundError('Customer not found');
    if (b.email && !b.email.split(/[,;]/).every((s) => isEmail(s.trim()))) throw new BadRequestError('Alert email is not valid (separate several with commas)');
    if (b.phone && !normalizePhone(b.phone)) throw new BadRequestError('Alert mobile must be an Indian mobile number or start with +country code');
    const settings = { ...((c.settings as object | null) ?? {}), notify: b };
    await prisma.customer.update({ where: { id: customerId }, data: { settings: toJson(settings) } });
    await audit(prisma, user.id, 'customer', customerId, 'notify_settings', b);
    return this.customerSettings(customerId);
  }
}

/** First of each key, in order. */
function unique<T>(list: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const notificationsService = new NotificationsService();

/**
 * Background alerts job: adds missing default templates, then every NOTIFY_INTERVAL_MS (default 15 s)
 * reads what happened (tracking, invoices, receipts, tickets, wallet, schedules...) and sends the queue.
 * NOTIFY_WORKER=false turns the loop off on this server (templates are still added). Returns a stop function.
 */
export function startNotificationsJob(): () => void {
  notificationsService.ready().catch((err) => log.error({ err }, 'Could not add the default alert templates'));
  if (process.env.NOTIFY_WORKER === 'false') return () => {};
  const every = Number(process.env.NOTIFY_INTERVAL_MS ?? 15_000);
  const timer = setInterval(() => void notificationsService.tick(), every);
  timer.unref?.();
  log.info({ everyMs: every }, 'Alerts job started');
  return () => clearInterval(timer);
}

import QRCode from 'qrcode';
import { BadRequestError, NotFoundError } from '../../core/http';
import { childLogger } from '../../core/logger';
import { prisma, toJson } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEnd, istToday } from '../../utils/dates';
import type { AuthUser } from '../auth/auth.types';
import { buildIrnPayload, canCancelIrn, CANCEL_REASONS, EInvoiceDoc, notApplicable, payloadProblems, tooOldToReport } from './irn-payload';
import { IrpProvider, irpFromEnv } from './irp-provider';
import { BulkGenerateBody, CancelIrnBody, DocKind, docKind, EInvoiceSettings, EInvoiceSettingsSchema, RegisterQuery } from './einvoice.validation';

export { EInvoiceSettingsSchema, type EInvoiceSettings } from './einvoice.validation';

const log = childLogger('einvoice');

const n = (v: unknown) => Number(v ?? 0);
const settingsOf = (c: { einvoiceSettings: unknown }): EInvoiceSettings => EInvoiceSettingsSchema.parse(c.einvoiceSettings ?? {});
/** Unique key of the e-invoice row of a document. */
const rowKey = (kind: DocKind, id: string) => (kind === 'invoice' ? { invoiceId: id } : { noteId: id });

type Buyer = { gstin: string | null; name: string; address: string | null; city: string | null; pincode: string | null; country: string };
const buyerSelect = { code: true, gstin: true, name: true, address: true, city: true, pincode: true, country: true } as const;

/** The document kind in the URL; anything else is a 400, not a server error. */
export const kindOf = (kind: string): DocKind => {
  const r = docKind.safeParse(kind);
  if (!r.success) throw new BadRequestError('Kind must be "invoice" or "note"');
  return r.data;
};

/** GST e-invoicing (IRN from the IRP) for invoices and credit / debit notes. */
export class EInvoiceService {
  irp: IrpProvider = irpFromEnv();

  /** The document in IRP terms, plus its company settings and current e-invoice row. */
  private async load(kind: DocKind, id: string) {
    if (kind === 'invoice') {
      const inv = await prisma.invoice.findFirst({ where: { OR: [{ id }, { invoiceNo: id }] }, include: { company: true, customer: true, einvoice: true } });
      if (!inv) throw new NotFoundError('Invoice not found');
      const doc: EInvoiceDoc = {
        docType: 'INV', docNo: inv.invoiceNo, docDate: inv.invoiceDate,
        seller: this.seller(inv.company), buyer: this.buyer(inv.customer),
        grossAmount: n(inv.taxableAmount) + n(inv.discount), discount: n(inv.discount), taxableAmount: n(inv.taxableAmount), gstRate: n(inv.gstRate),
        cgst: n(inv.cgst), sgst: n(inv.sgst), igst: n(inv.igst), nonTaxable: n(inv.nonTaxableAmount), total: n(inv.total),
      };
      return { doc, company: inv.company, live: inv.status === 'FINAL', row: inv.einvoice, link: { invoiceId: inv.id }, entity: 'invoice', entityId: inv.id };
    }
    const note = await prisma.customerNote.findFirst({ where: { OR: [{ id }, { noteNo: id }] }, include: { company: true, customer: true, einvoice: true, invoice: true } });
    if (!note) throw new NotFoundError('Note not found');
    const doc: EInvoiceDoc = {
      docType: note.kind === 'CREDIT' ? 'CRN' : 'DBN', docNo: note.noteNo, docDate: note.noteDate,
      seller: this.seller(note.company), buyer: this.buyer(note.customer),
      grossAmount: n(note.taxableAmount), discount: 0, taxableAmount: n(note.taxableAmount), gstRate: n(note.gstRate),
      cgst: n(note.cgst), sgst: n(note.sgst), igst: n(note.igst), nonTaxable: 0, total: n(note.total),
      refInvoice: note.invoice ? { no: note.invoice.invoiceNo, date: note.invoice.invoiceDate } : null,
    };
    return { doc, company: note.company, live: note.status === 'ACTIVE', row: note.einvoice, link: { noteId: note.id }, entity: 'note', entityId: note.id };
  }

  private seller(c: { gstin: string | null; name: string; address: string | null; stateCode: string | null; einvoiceSettings: unknown }) {
    const s = settingsOf(c);
    return { gstin: c.gstin, name: c.name, address: c.address, city: s.city, pincode: s.pincode ?? c.address?.match(/\b[1-9]\d{5}\b/)?.[0], stateCode: c.stateCode || c.gstin?.slice(0, 2) };
  }

  private buyer(c: Buyer) {
    return { gstin: c.gstin, name: c.name, address: c.address, city: c.city, pincode: c.pincode, country: c.country };
  }

  /** Does this document need an IRN? null = yes, otherwise why not. */
  private skipReason(company: { einvoiceSettings: unknown }, doc: EInvoiceDoc) {
    const s = settingsOf(company);
    if (!s.enabled) return 'E-invoicing is not switched on for this company';
    if (s.from && doc.docDate < new Date(`${s.from}T00:00:00+05:30`)) return `Dated before e-invoicing start (${s.from})`;
    return notApplicable(doc);
  }

  /** Make the IRN for an invoice or note. */
  async generate(kind: DocKind, id: string, user: AuthUser) {
    const d = await this.load(kind, id);
    if (!d.live) throw new BadRequestError('The document is cancelled');
    if (d.row?.status === 'GENERATED') throw new BadRequestError(`IRN already generated: ${d.row.irn}`);
    if (d.row?.status === 'CANCELLED') throw new BadRequestError('The IRN of this document was cancelled. The IRP does not accept the same number again: issue a new document.');
    const skip = this.skipReason(d.company, d.doc);
    if (skip) throw new BadRequestError(skip);
    if (settingsOf(d.company).thirtyDayRule && tooOldToReport(d.doc.docDate)) {
      throw new BadRequestError('The IRP does not accept documents older than 30 days for this company (turnover 10 crore or more)');
    }
    const irnPayload = buildIrnPayload(d.doc);
    const payload = toJson(irnPayload);
    const problems = payloadProblems(d.doc);
    const save = (data: { status: string; error: string | null; irn?: string; ackNo?: string; ackDate?: Date; signedInvoice?: string; signedQrCode?: string }) =>
      prisma.eInvoice.upsert({
        where: rowKey(kind, d.entityId),
        create: { docType: d.doc.docType, ...d.link, mode: this.irp.mode, payload, createdById: user.id, ...data },
        update: { mode: this.irp.mode, payload, ...data },
      });
    if (problems.length) {
      await save({ status: 'FAILED', error: problems.join('. ') });
      throw new BadRequestError(problems.join('. '));
    }
    try {
      const r = await this.irp.generate(irnPayload, d.doc.docDate);
      const dup = await prisma.eInvoice.findUnique({ where: { irn: r.irn }, select: { id: true } });
      if (dup && dup.id !== d.row?.id) throw new BadRequestError(`Duplicate IRN: this document number was already reported (${r.irn.slice(0, 12)}…)`);
      await save({ status: 'GENERATED', irn: r.irn, ackNo: r.ackNo, ackDate: r.ackDate, signedInvoice: r.signedInvoice, signedQrCode: r.signedQrCode, error: null });
      await audit(prisma, user.id, d.entity, d.entityId, 'irn_generate', { irn: r.irn, ackNo: r.ackNo, mode: this.irp.mode });
    } catch (e) {
      const msg = (e as Error).message;
      await save({ status: 'FAILED', error: msg });
      throw e instanceof BadRequestError ? e : new BadRequestError(`IRP: ${msg}`);
    }
    return this.status(kind, d.entityId);
  }

  /** Called after an invoice / note is saved. Never stops the save: a failure is kept on the row. */
  async autoGenerate(kind: DocKind, id: string, user: AuthUser) {
    try {
      const d = await this.load(kind, id);
      if (!settingsOf(d.company).autoGenerate || this.skipReason(d.company, d.doc)) return;
      await this.generate(kind, id, user);
    } catch (e) {
      log.warn(`Auto IRN for ${kind} ${id} failed: ${(e as Error).message}`);
    }
  }

  /** Cancel an IRN on the IRP (only within 24 hours of generation). */
  async cancel(kind: DocKind, id: string, b: CancelIrnBody, user: AuthUser) {
    const d = await this.load(kind, id);
    if (d.row?.status !== 'GENERATED' || !d.row.irn || !d.row.ackDate) throw new BadRequestError('No active IRN on this document');
    if (!canCancelIrn(d.row.ackDate)) throw new BadRequestError('IRN can be cancelled only within 24 hours. Issue a credit note instead.');
    const r = await this.irp.cancel(d.row.irn, b.reason, b.remark, d.doc.seller.gstin ?? '');
    await prisma.eInvoice.update({ where: { id: d.row.id }, data: { status: 'CANCELLED', cancelledAt: r.cancelledAt, cancelReason: CANCEL_REASONS[b.reason], cancelRemark: b.remark } });
    await audit(prisma, user.id, d.entity, d.entityId, 'irn_cancel', { irn: d.row.irn, reason: CANCEL_REASONS[b.reason], remark: b.remark });
    return this.status(kind, d.entityId);
  }

  /** E-invoice state of a document, with the problems the IRP would raise. */
  async status(kind: DocKind, id: string) {
    const d = await this.load(kind, id);
    const skip = this.skipReason(d.company, d.doc);
    const row = d.row ?? (await prisma.eInvoice.findUnique({ where: rowKey(kind, d.entityId) }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { signedInvoice: _si, payload: _p, ...rest } = row ?? ({} as any);
    return {
      kind, id: d.entityId, docNo: d.doc.docNo, docType: d.doc.docType,
      state: row?.status ?? (skip ? 'NOT_APPLICABLE' : 'PENDING'),
      reason: row ? null : skip,
      problems: row?.status === 'GENERATED' || skip ? [] : payloadProblems(d.doc),
      cancellable: row?.status === 'GENERATED' && !!row.ackDate && canCancelIrn(row.ackDate),
      einvoice: row ? rest : null,
      mode: row?.mode ?? this.irp.mode,
    };
  }

  /** Register of invoices and notes in a period with their e-invoice state. */
  async register(q: RegisterQuery) {
    const to = istEnd(q.to ?? istToday());
    const from = q.from ?? new Date(to.getTime() - 30 * 86_400_000);
    const include = {
      company: { select: { einvoiceSettings: true } },
      customer: { select: buyerSelect },
      einvoice: { select: { status: true, error: true, irn: true, ackNo: true, ackDate: true, mode: true } },
    } as const;
    const [invs, notes] = await Promise.all([
      prisma.invoice.findMany({ where: { invoiceDate: { gte: from, lte: to }, status: 'FINAL' }, select: { id: true, invoiceNo: true, invoiceDate: true, total: true, ...include }, orderBy: { invoiceDate: 'desc' }, take: 1000 }),
      prisma.customerNote.findMany({ where: { noteDate: { gte: from, lte: to }, status: 'ACTIVE' }, select: { id: true, noteNo: true, noteDate: true, kind: true, total: true, ...include }, orderBy: { noteDate: 'desc' }, take: 1000 }),
    ]);
    const rows = [
      ...invs.map((i) => ({ kind: 'invoice' as const, id: i.id, docNo: i.invoiceNo, docType: 'INV', date: i.invoiceDate, customer: i.customer, company: i.company, total: i.total, e: i.einvoice })),
      ...notes.map((x) => ({ kind: 'note' as const, id: x.id, docNo: x.noteNo, docType: x.kind === 'CREDIT' ? 'CRN' : 'DBN', date: x.noteDate, customer: x.customer, company: x.company, total: x.total, e: x.einvoice })),
    ].map((r) => {
      const skip = this.skipReason(r.company, { docType: 'INV', docNo: r.docNo, docDate: r.date, buyer: this.buyer(r.customer) } as EInvoiceDoc);
      return {
        kind: r.kind, id: r.id, docNo: r.docNo, docType: r.docType, date: r.date, total: r.total,
        customer: { code: r.customer.code, name: r.customer.name, gstin: r.customer.gstin },
        state: r.e?.status ?? (skip ? 'NOT_APPLICABLE' : 'PENDING'),
        reason: r.e ? r.e.error : skip,
        irn: r.e?.irn ?? null, ackNo: r.e?.ackNo ?? null, ackDate: r.e?.ackDate ?? null, mode: r.e?.mode ?? null,
      };
    });
    rows.sort((a, b) => b.date.getTime() - a.date.getTime());
    const filtered = q.state ? rows.filter((r) => r.state === q.state) : rows;
    const count = (s: string) => rows.filter((r) => r.state === s).length;
    return { from, to, mode: this.irp.mode, summary: { PENDING: count('PENDING'), FAILED: count('FAILED'), GENERATED: count('GENERATED'), CANCELLED: count('CANCELLED'), NOT_APPLICABLE: count('NOT_APPLICABLE') }, rows: filtered };
  }

  /** QR image (SVG) and IRN lines for the printed invoice, if it has an IRN. */
  async printBlock(kind: DocKind, id: string) {
    const row = await prisma.eInvoice.findUnique({ where: rowKey(kind, id), select: { status: true, signedQrCode: true, irn: true, ackNo: true, ackDate: true, mode: true } });
    if (!row || row.status !== 'GENERATED' || !row.signedQrCode) return null;
    const qrSvg = await QRCode.toString(row.signedQrCode, { type: 'svg', margin: 0, errorCorrectionLevel: 'L' });
    return { irn: row.irn!, ackNo: row.ackNo!, ackDate: row.ackDate!, qrSvg, sandbox: row.mode === 'SANDBOX' };
  }

  /** True when the document still has an IRN that is not cancelled (it then cannot be cancelled in books). */
  async hasActiveIrn(kind: DocKind, id: string) {
    const row = await prisma.eInvoice.findUnique({ where: rowKey(kind, id), select: { status: true } });
    return row?.status === 'GENERATED';
  }

  /** Generate IRNs for many pending documents one after another; each result says OK or why not. */
  async bulkGenerate(b: BulkGenerateBody, user: AuthUser) {
    const results = [];
    for (const d of b.docs) {
      try {
        const r = await this.generate(d.kind, d.id, user);
        results.push({ ...d, ok: true, docNo: r.docNo, irn: r.einvoice?.irn });
      } catch (e) {
        results.push({ ...d, ok: false, error: (e as Error).message });
      }
    }
    return { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  }

  // ---- company e-invoice settings ----

  async getSettings(companyId: string) {
    const c = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true, einvoiceSettings: true } });
    if (!c) throw new NotFoundError('Company not found');
    return { companyId: c.id, mode: this.irp.mode, ...settingsOf(c) };
  }

  async saveSettings(companyId: string, b: EInvoiceSettings, user: AuthUser) {
    const c = await prisma.company.findUnique({ where: { id: companyId }, select: { gstin: true } });
    if (!c) throw new NotFoundError('Company not found');
    if (b.enabled && !c.gstin) throw new BadRequestError('Add the company GSTIN before switching on e-invoicing');
    await prisma.company.update({ where: { id: companyId }, data: { einvoiceSettings: toJson(b) } });
    await audit(prisma, user.id, 'company', companyId, 'einvoice_settings', b);
    return this.getSettings(companyId);
  }
}

export const eInvoiceService = new EInvoiceService();

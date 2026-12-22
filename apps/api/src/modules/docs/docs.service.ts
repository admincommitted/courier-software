import { NotFoundError } from '../../core/http';
import { prisma } from '../../lib/prisma';
import { readDocToken } from '../../utils/doc-link';
import { customerEntries } from '../accounts/accounts.service';
import { statement } from '../accounts/ledger';
import type { AuthUser } from '../auth/auth.types';
import { eInvoiceService } from '../einvoice/einvoice.service';
import { invoiceHtml, invoicesService } from '../invoices/invoices.service';
import { swOn } from '../notifications/switch-map';
import { reportBuilderService } from '../reports/report-builder';
import { awbLabelHtml } from '../shipments/awb-label';
import { storageService } from '../storage/storage.service';

/** What a document link opens: an HTML page, a file, or a CSV download. */
export type DocAnswer =
  | { kind: 'html'; html: string }
  | { kind: 'file'; data: Buffer; mime: string; name: string }
  | { kind: 'csv'; name: string; rows: unknown[][] };

/** File name of a CSV download: letters, digits, _ and - only. */
const csvName = (name: string) => `${name.replace(/[^A-Za-z0-9_-]+/g, '-')}.csv`;

/**
 * Documents opened from links in alerts (no login: the signed token is the
 * permission, and it opens only the one document it names).
 */
export class DocsService {
  async open(token: string): Promise<DocAnswer> {
    const ref = readDocToken(token);
    if (!ref) throw new NotFoundError('This link is not valid or has expired');

    if (ref.k === 'awb' || ref.k === 'label' || ref.k === 'pod') {
      const s = await prisma.shipment.findUnique({
        where: { id: ref.i },
        include: { service: { select: { code: true, name: true } }, hub: { select: { code: true } }, customer: { select: { settings: true, billingCompany: { select: { name: true } } } } },
      });
      if (!s || s.status === 'CANCELLED') throw new NotFoundError('AWB not found');
      if (ref.k === 'awb') {
        // "Show amount in AWB PDF1" / "Show all amount" print the charges; "Hide all amount" wins.
        const st = s.customer.settings;
        const amounts = !swOn(st, 'hide_all_amount_in_pdf_1') && (swOn(st, 'show_all_amount_in_pdf_1') || swOn(st, 'show_amount_in_docket_pdf1_attachment'));
        return { kind: 'html', html: awbLabelHtml([s], s.customer.billingCompany?.name ?? '', { amounts }) };
      }
      if (ref.k === 'label') {
        if (!s.labelData) throw new NotFoundError('No carrier label for this AWB');
        const fmt = s.labelFormat ?? 'PDF';
        const mime = fmt === 'PNG' ? 'image/png' : fmt === 'ZPL' ? 'text/plain' : 'application/pdf';
        return { kind: 'file', data: Buffer.from(s.labelData, 'base64'), mime, name: `${s.awbNo}.${fmt.toLowerCase()}` };
      }
      if (!s.podPath) throw new NotFoundError('No POD for this AWB');
      const f = await storageService.read(s.podPath);
      return { kind: 'file', data: f.data, mime: f.mime, name: `POD-${s.awbNo}` };
    }

    if (ref.k === 'invoice') {
      const inv = await invoicesService.get(ref.i).catch(() => null);
      if (!inv || (inv as { status?: string }).status === 'CANCELLED') throw new NotFoundError('Invoice not found');
      return { kind: 'html', html: invoiceHtml(inv, await eInvoiceService.printBlock('invoice', inv.id)) };
    }

    if (ref.k === 'ledger') {
      const c = await prisma.customer.findUnique({ where: { id: ref.i }, select: { code: true } });
      if (!c) throw new NotFoundError('Customer not found');
      const l = statement(await customerEntries(prisma, ref.i), ref.f ? new Date(ref.f) : undefined, ref.t ? new Date(ref.t) : undefined);
      return {
        kind: 'csv',
        name: csvName(`ledger-${c.code}`),
        rows: [
          ['Date', 'Type', 'Ref', 'Narration', 'Debit', 'Credit', 'Balance'],
          ['', 'OPENING', '', '', '', '', l.opening],
          ...l.rows.map((r) => [r.date.toISOString().slice(0, 10), r.type, r.ref, r.narration ?? '', r.debit, r.credit, r.balance]),
          ['', 'CLOSING', '', '', l.totalDebit, l.totalCredit, l.closing],
        ],
      };
    }

    // MIS: a saved report, run for this customer only, without cost columns.
    const system = { id: 'system', permissions: [], hubIds: [], customerId: ref.i, role: 'Customer' } as unknown as AuthUser;
    const query = { from: ref.f!, to: ref.t!, dateField: 'booking', page: 1, pageSize: 50 } as unknown as Parameters<typeof reportBuilderService.run>[1];
    const out = await reportBuilderService.run(ref.r!, query, system, { customerId: ref.i }, true, true);
    return { kind: 'csv', name: csvName(`${out.report.name}-${ref.f}-to-${ref.t}`), rows: [out.columns.map((c) => c.label), ...out.rows] };
  }
}

export const docsService = new DocsService();

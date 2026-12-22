import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma, type DbTx } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEnd, istStart, istToday } from '../../utils/dates';
import { lockRows } from '../../utils/db';
import { D, Decimal, money } from '../../utils/money';
import type { AuthUser } from '../auth/auth.types';
import { eInvoiceService } from '../einvoice/einvoice.service';
import { applies, swOn, switchesSaved } from '../notifications/switch-map';
import { computeGst } from '../rates/rate-engine';
import { customInvoiceHtml, layoutFor } from './custom-invoice';
import { invoiceHtml } from './invoice-html';
import type { CreateInvoiceBody, ListInvoicesQuery, LockAllBody, PeriodBody } from './invoices.validation';

export { invoiceHtml, type IrnBlock } from './invoice-html';

type TaxMode = { taxMode: 'GST' | 'LUT' | 'SEZ_IGST' | 'RCM' | 'NONE'; roundTotal: boolean };

/**
 * Customer switches for tax on invoices. "GST applicable" off (once switches are
 * saved) means no GST; SEZ without GST (LUT) and SEZ with IGST win over it.
 */
export function taxModeOf(settings: unknown): TaxMode {
  const saved = switchesSaved(settings);
  const on = (k: string) => swOn(settings, k);
  const taxMode = on('is_lut_apply') ? 'LUT' : on('sez_igst') ? 'SEZ_IGST' : !applies(settings, 'is_gst_apply') ? 'NONE' : on('reverse_charge_mechanism_gst') ? 'RCM' : 'GST';
  return { taxMode, roundTotal: saved && !on('dont_round_invoice_total') };
}

// Invoice periods are Indian dates (see utils/dates).
const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();

/** Service switch "GST applicable" off: the AWB carries no GST. */
const noGstService = (serviceSettings: unknown) => !applies(serviceSettings, 'is_gst_apply');

type Amount = Prisma.Decimal | number | null;
type BillLine = { freight: Amount; fuelSurcharge: Amount; otherCharges: Amount; discount: Amount; nonTaxableAmount: Amount; taxableAmount: Amount; noGst?: boolean };

/** Fields of each AWB the invoice totals are made from. */
const amountSelect = { freight: true, fuelSurcharge: true, otherCharges: true, discount: true, nonTaxableAmount: true, taxableAmount: true } as const;

const invoiceInclude = {
  company: true,
  customer: true,
  einvoice: { select: { status: true, irn: true, ackNo: true, ackDate: true, mode: true, error: true } },
  shipments: {
    orderBy: { bookingDate: 'asc' },
    select: {
      id: true, awbNo: true, bookingDate: true, forwardingNo: true, destCountry: true, destCity: true, pieces: true, chargeableWeight: true, freight: true, fuelSurcharge: true, otherCharges: true, discount: true, nonTaxableAmount: true, taxableAmount: true,
      service: { select: { code: true, name: true, mode: true, vendor: { select: { code: true } } } },
      // for custom invoice layouts
      referenceNo: true, shipper: true, consignee: true, docType: true, productCode: true, contents: true, actualWeight: true, volumetricWeight: true, declaredValue: true, forwardingNo2: true, mawbNo: true,
      commercialInvoiceNo: true, remarks: true, receiverName: true, deliveredAt: true, inScannedAt: true, originCountry: true, bookingExtra: true, rateBreakup: true,
      hub: { select: { code: true, name: true } }, boxes: { select: { length: true, breadth: true, height: true, count: true } },
    },
  },
} satisfies Prisma.InvoiceInclude;

const byIdOrNo = (id: string): Prisma.InvoiceWhereInput => ({ OR: [{ id }, { invoiceNo: id }] });

export class InvoicesService {
  private unbilledWhere(p: PeriodBody): Prisma.ShipmentWhereInput {
    return {
      customerId: p.customerId,
      invoiceId: null,
      status: { not: 'CANCELLED' },
      onHold: false,
      bookingDate: { gte: istStart(p.from), lte: istEnd(p.to) },
      serviceId: p.serviceId,
      id: p.shipmentIds ? { in: p.shipmentIds } : undefined,
    };
  }

  private totals(ships: BillLine[], gstRate: number, sameState: boolean, tax: TaxMode = { taxMode: 'GST', roundTotal: false }) {
    const sum = (k: keyof typeof amountSelect, list = ships) => money(list.reduce((s, x) => s.add(x[k] ?? 0), D(0)));
    const taxable = sum('taxableAmount');
    const nonTaxable = sum('nonTaxableAmount');
    // Service switch "GST applicable" off: those AWBs carry no GST.
    const exempt = sum('taxableAmount', ships.filter((x) => x.noGst));
    const gst = computeGst(taxable.sub(exempt), gstRate, sameState);
    // Charges outside GST (duty, reimbursements) are added after tax. Reverse charge: the customer pays the tax to the government.
    const exact = money((tax.taxMode === 'RCM' ? taxable : gst.total.add(exempt)).add(nonTaxable));
    const total = tax.roundTotal ? exact.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : exact;
    return { freight: sum('freight'), fuelSurcharge: sum('fuelSurcharge'), otherCharges: sum('otherCharges'), discount: sum('discount'), nonTaxableAmount: nonTaxable, taxableAmount: taxable, gstRate: D(gstRate), ...gst, taxMode: tax.taxMode, roundOff: money(total.sub(exact)), total: money(total) };
  }

  private async context(customerId: string) {
    const customer = await prisma.customer.findUnique({ where: { id: customerId }, include: { billingCompany: true } });
    if (!customer) throw new NotFoundError('Customer not found');
    if (!customer.billingCompany) throw new BadRequestError('Set a billing company on the customer first');
    const tax = taxModeOf(customer.settings);
    const gstRate = tax.taxMode === 'LUT' || tax.taxMode === 'NONE' ? 0 : Number(process.env.GST_RATE ?? 18);
    const sameState = tax.taxMode !== 'SEZ_IGST' && !!customer.state && norm(customer.state) === norm(customer.billingCompany.state);
    return { customer, company: customer.billingCompany, gstRate, sameState, tax };
  }

  list(q: ListInvoicesQuery) {
    return prisma.invoice.findMany({ where: q, orderBy: { invoiceDate: 'desc' }, take: 500, include: { customer: { select: { code: true, name: true } }, _count: { select: { shipments: true } } } });
  }

  async preview(p: PeriodBody) {
    const { customer, company, gstRate, sameState, tax } = await this.context(p.customerId);
    const rows = await prisma.shipment.findMany({
      where: this.unbilledWhere(p),
      orderBy: { bookingDate: 'asc' },
      select: { id: true, awbNo: true, bookingDate: true, forwardingNo: true, destCountry: true, pieces: true, chargeableWeight: true, ...amountSelect, service: { select: { code: true, settings: true } } },
    });
    // the service switches are only needed for the totals, not in the answer
    const shipments = rows.map(({ service: { settings: _s, ...service }, ...s }) => ({ ...s, service }));
    const lines = rows.map((s) => ({ ...s, noGst: noGstService(s.service.settings) }));
    return { customer: { id: customer.id, name: customer.name, state: customer.state }, company: { id: company.id, name: company.name, state: company.state }, shipments, ...this.totals(lines, gstRate, sameState, tax) };
  }

  async create(p: CreateInvoiceBody, user: AuthUser) {
    const { customer, company, gstRate, sameState, tax } = await this.context(p.customerId);
    const invoice = await prisma.$transaction(async (tx: DbTx) => {
      const series = await tx.invoiceSeries.findUnique({ where: { id: p.seriesId } });
      if (!series || !series.active || series.companyId !== company.id) throw new BadRequestError("Invoice series doesn't belong to the customer's billing company");
      // Lock the rows so a parallel invoice can't take the same AWBs.
      const ids = (await tx.shipment.findMany({ where: this.unbilledWhere(p), select: { id: true } })).map((s) => s.id);
      if (!ids.length) throw new BadRequestError('No unbilled shipments in this period');
      await lockRows(tx, 'Shipment', ids);
      const ships = await tx.shipment.findMany({
        where: { id: { in: ids }, invoiceId: null },
        select: { id: true, awbNo: true, ...amountSelect, service: { select: { settings: true } } },
      });
      if (ships.length !== ids.length) throw new BadRequestError('Some shipments were just invoiced by someone else. Try again.');
      const zeroRated = ships.filter((s) => D(s.taxableAmount).lte(0)).map((s) => s.awbNo);
      if (zeroRated.length) throw new BadRequestError(`These AWBs have no rate: ${zeroRated.slice(0, 10).join(', ')}`);

      // Next number of the series: the UPDATE locks the series row until the transaction ends, so numbers never repeat.
      const { nextNo } = await tx.invoiceSeries.update({ where: { id: series.id }, data: { nextNo: { increment: 1 } }, select: { nextNo: true } });
      const invoiceNo = series.prefix + String(nextNo - 1).padStart(series.width, '0') + (series.suffix ?? '');
      const t = this.totals(ships.map((s) => ({ ...s, noGst: noGstService(s.service.settings) })), gstRate, sameState, tax);
      const inv = await tx.invoice.create({
        data: {
          invoiceNo,
          invoiceDate: p.invoiceDate ?? istToday(),
          companyId: company.id,
          customerId: customer.id,
          periodFrom: p.from,
          periodTo: p.to,
          ...t,
          // Open until someone locks it ("Lock all invoices" or the lock button).
          locked: false,
          createdById: user.id,
        },
        select: { id: true },
      });
      await tx.shipment.updateMany({ where: { id: { in: ids } }, data: { invoiceId: inv.id } });
      return inv;
    });
    await audit(prisma, user.id, 'invoice', invoice.id, 'create');
    await eInvoiceService.autoGenerate('invoice', invoice.id, user);
    return this.get(invoice.id);
  }

  async get(id: string) {
    const inv = await prisma.invoice.findFirst({ where: byIdOrNo(id), include: invoiceInclude });
    if (!inv) throw new NotFoundError('Invoice not found');
    return inv;
  }

  /** The printed invoice (HTML): the requested / customer's custom layout, else the system default, else the built-in one. */
  async printHtml(id: string, layoutCode?: string) {
    const inv = await this.get(id);
    const [irn, layout] = await Promise.all([
      eInvoiceService.printBlock('invoice', inv.id),
      layoutCode === 'BUILTIN' ? null : layoutFor(inv.customer.settings, layoutCode),
    ]);
    if (!layout) return invoiceHtml(inv, irn);
    const irnHtml = irn ? `<div class=qr>${irn.qrSvg}</div><div>IRN: <b>${irn.irn}</b><br>Ack no.: ${irn.ackNo} · Ack date: ${irn.ackDate.toISOString().slice(0, 10)}${irn.sandbox ? '<br><b class=cancel>SANDBOX IRN: test only</b>' : ''}</div>` : '';
    return customInvoiceHtml(inv, layout, irnHtml);
  }

  async cancel(id: string, reason: string, user: AuthUser) {
    const inv = await this.get(id);
    if (inv.status === 'CANCELLED') throw new BadRequestError('Already cancelled');
    const [paid, notes, irn] = await Promise.all([
      prisma.receiptAllocation.count({ where: { invoiceId: inv.id, receipt: { status: 'ACTIVE' } } }),
      prisma.customerNote.count({ where: { invoiceId: inv.id, status: 'ACTIVE' } }),
      eInvoiceService.hasActiveIrn('invoice', inv.id),
    ]);
    if (paid || notes) throw new BadRequestError('Receipts or credit/debit notes are linked to this invoice. Cancel those first.');
    if (irn) throw new BadRequestError('This invoice has an IRN. Cancel the IRN first (within 24 hours of generation), or issue a credit note.');
    await prisma.$transaction([
      prisma.shipment.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } }),
      // Number is kept (no gaps in GST series); the invoice stays as CANCELLED.
      prisma.invoice.update({ where: { id: inv.id }, data: { status: 'CANCELLED', locked: true } }),
    ]);
    await audit(prisma, user.id, 'invoice', inv.id, 'cancel', { reason, awbs: inv.shipments.map((s) => s.awbNo) });
    return this.get(inv.id);
  }

  /** Lock or unlock one invoice. A locked invoice freezes its AWBs, even for users with awb:unlock. */
  async setLock(id: string, locked: boolean, reason: string | undefined, user: AuthUser) {
    const inv = await prisma.invoice.findFirst({ where: byIdOrNo(id), select: { id: true, status: true, locked: true } });
    if (!inv) throw new NotFoundError('Invoice not found');
    if (inv.status === 'CANCELLED') throw new BadRequestError('Invoice is cancelled');
    if (inv.locked === locked) throw new BadRequestError(locked ? 'Already locked' : 'Already unlocked');
    if (!locked && !reason) throw new BadRequestError('Give a reason to unlock');
    await prisma.invoice.update({ where: { id: inv.id }, data: { locked } });
    await audit(prisma, user.id, 'invoice', inv.id, locked ? 'lock' : 'unlock', reason ? { reason } : undefined);
    return this.get(inv.id);
  }

  /** ITD "Lock all invoices": locks every open invoice, optionally up to an invoice date. */
  async lockAll(p: LockAllBody, user: AuthUser) {
    const where: Prisma.InvoiceWhereInput = { locked: false, status: { not: 'CANCELLED' }, customerId: p.customerId, invoiceDate: p.to ? { lte: istEnd(p.to) } : undefined };
    const { count } = await prisma.invoice.updateMany({ where, data: { locked: true } });
    await audit(prisma, user.id, 'invoice', 'all', 'lock_all', { count, customerId: p.customerId, to: p.to });
    return { locked: count };
  }
}

export const invoicesService = new InvoicesService();

/** One invoice with company, customer, e-invoice state and its AWBs (what get() returns). */
export type InvoiceDetail = Awaited<ReturnType<InvoicesService['get']>>;

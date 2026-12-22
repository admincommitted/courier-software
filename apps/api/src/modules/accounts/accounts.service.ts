import { BadRequestError, NotFoundError } from '../../core/http';
import { prisma, Prisma, type DbTx } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { istEndOpt, istStartOpt } from '../../utils/dates';
import { lockRows } from '../../utils/db';
import { D, money } from '../../utils/money';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import { eInvoiceService } from '../einvoice/einvoice.service';
import { switchOn } from '../masters/party-settings';
import { computeGst } from '../rates/rate-engine';
import { moveWallet } from '../wallet/ledger';
import { dateRange, groupInto, gstRate } from './accounts.helpers';
import type { LedgerQuery, NoteBody, NoteListQuery, OutstandingQuery, ReceiptBody, ReceiptListQuery } from './accounts.validation';
import { checkBankAccount } from './bank';
import { ageing, type LedgerEntry, statement } from './ledger';

type EntriesDb = Pick<DbTx, 'invoice' | 'customerNote' | 'receipt' | 'openingBalance' | 'customerRefund'>;

const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();

/** Value of booked, not yet invoiced credit AWBs: taxable + GST + charges outside GST. */
const unbilledValue = (sum: { taxableAmount: Prisma.Decimal | null; nonTaxableAmount: Prisma.Decimal | null }) =>
  money(D(sum.taxableAmount ?? 0).mul(1 + gstRate() / 100).add(D(sum.nonTaxableAmount ?? 0)));

/** Open amount on each FINAL invoice: total + debit notes - credit notes - receipts allocated. */
export async function invoiceOutstanding(db: Pick<DbTx, 'invoice'>, where: Prisma.InvoiceWhereInput) {
  const invoices = await db.invoice.findMany({
    where: { ...where, status: 'FINAL' },
    orderBy: { invoiceDate: 'asc' },
    select: {
      id: true, invoiceNo: true, invoiceDate: true, total: true, customerId: true,
      allocations: { where: { receipt: { status: 'ACTIVE' } }, select: { amount: true } },
      notes: { where: { status: 'ACTIVE' }, select: { kind: true, total: true } },
    },
  });
  return invoices.map((i) => {
    const received = i.allocations.reduce((s, a) => s.add(a.amount), D(0));
    const adj = i.notes.reduce((s, n) => (n.kind === 'DEBIT' ? s.add(n.total) : s.sub(n.total)), D(0));
    const outstanding = money(D(i.total).add(adj).sub(received));
    return { id: i.id, invoiceNo: i.invoiceNo, invoiceDate: i.invoiceDate, customerId: i.customerId, total: i.total, received: money(received), adjustments: money(adj), outstanding };
  });
}

/**
 * Ledger entries (invoices, notes, receipts, openings, refunds) of one customer, or of every customer when
 * `customerId` is left out, grouped by customer id. Five queries whatever the number of customers.
 */
async function entriesByCustomer(db: EntriesDb, customerId?: string): Promise<Map<string, LedgerEntry[]>> {
  const one = customerId ? { customerId } : {};
  const [invoices, notes, receipts, openings, refunds] = await Promise.all([
    db.invoice.findMany({ where: { ...one, status: 'FINAL' }, select: { id: true, customerId: true, invoiceNo: true, invoiceDate: true, total: true } }),
    db.customerNote.findMany({ where: { ...one, status: 'ACTIVE' }, select: { id: true, customerId: true, noteNo: true, kind: true, noteDate: true, total: true, reason: true } }),
    db.receipt.findMany({
      where: { ...one, status: 'ACTIVE' },
      select: { id: true, customerId: true, receiptNo: true, receiptDate: true, amount: true, tdsAmount: true, deductionAmount: true, roundOff: true, mode: true, reference: true },
    }),
    db.openingBalance.findMany({ where: { ...one, party: 'CUSTOMER', status: 'ACTIVE' }, select: { id: true, customerId: true, asOf: true, notes: true, amount: true } }),
    db.customerRefund.findMany({ where: { ...one, status: 'ACTIVE' }, select: { id: true, customerId: true, refundNo: true, refundDate: true, mode: true, reference: true, amount: true } }),
  ]);
  const map = new Map<string, LedgerEntry[]>();
  for (const i of invoices) groupInto(map, i.customerId, { date: i.invoiceDate, type: 'INVOICE', ref: i.invoiceNo, id: i.id, narration: 'Tax invoice', debit: i.total, credit: 0 });
  for (const n of notes) {
    groupInto(map, n.customerId, {
      date: n.noteDate, type: n.kind === 'CREDIT' ? 'CREDIT_NOTE' : 'DEBIT_NOTE', ref: n.noteNo, id: n.id, narration: n.reason,
      debit: n.kind === 'DEBIT' ? n.total : 0, credit: n.kind === 'CREDIT' ? n.total : 0,
    });
  }
  for (const r of receipts) {
    groupInto(map, r.customerId, {
      date: r.receiptDate, type: 'RECEIPT', ref: r.receiptNo, id: r.id,
      narration: `${r.mode}${r.reference ? ' ' + r.reference : ''}${D(r.tdsAmount).gt(0) ? ` (incl. TDS ${money(r.tdsAmount)})` : ''}${D(r.deductionAmount).gt(0) ? ` (deduction ${money(r.deductionAmount)})` : ''}${!D(r.roundOff).eq(0) ? ` (round off ${money(r.roundOff)})` : ''}`,
      debit: 0, credit: D(r.amount).add(r.tdsAmount).add(r.deductionAmount).add(r.roundOff),
    });
  }
  for (const o of openings) {
    if (!o.customerId) continue;
    groupInto(map, o.customerId, {
      date: o.asOf, type: 'OPENING', ref: 'Opening balance', id: o.id, narration: o.notes ?? 'Opening balance',
      debit: D(o.amount).gt(0) ? o.amount : 0, credit: D(o.amount).lt(0) ? D(o.amount).neg() : 0,
    });
  }
  for (const r of refunds) {
    groupInto(map, r.customerId, { date: r.refundDate, type: 'REFUND', ref: r.refundNo, id: r.id, narration: `Refund ${r.mode}${r.reference ? ' ' + r.reference : ''}`, debit: r.amount, credit: 0 });
  }
  return map;
}

/** Everything a customer owes or has paid, as ledger entries. */
export async function customerEntries(db: EntriesDb, customerId: string): Promise<LedgerEntry[]> {
  return (await entriesByCustomer(db, customerId)).get(customerId) ?? [];
}

/**
 * Credit exposure = ledger balance + value of booked but not yet invoiced AWBs
 * (taxable + GST). Used for the credit limit check at booking.
 */
export async function customerExposure(db: EntriesDb & Pick<DbTx, 'shipment'>, customerId: string) {
  const [entries, unbilled] = await Promise.all([
    customerEntries(db, customerId),
    db.shipment.aggregate({ where: { customerId, invoiceId: null, status: { not: 'CANCELLED' }, paymentMode: 'CREDIT' }, _sum: { taxableAmount: true, nonTaxableAmount: true } }),
  ]);
  const balance = statement(entries).closing;
  const value = unbilledValue(unbilled._sum);
  return { balance, unbilled: value, exposure: money(balance.add(value)) };
}

export class AccountsService {
  private async customerCompany(customerId: string, companyId?: string) {
    const customer = await prisma.customer.findUnique({ where: { id: customerId }, include: { billingCompany: true } });
    if (!customer) throw new NotFoundError('Customer not found');
    const company = companyId ? await prisma.company.findUnique({ where: { id: companyId } }) : customer.billingCompany;
    if (!company) throw new BadRequestError('Set a billing company on the customer first');
    return { customer, company };
  }

  // ---------- receipts ----------

  listReceipts(q: ReceiptListQuery) {
    return prisma.receipt.findMany({
      where: { customerId: q.customerId, status: q.status, ...dateRange('receiptDate', q) },
      orderBy: [{ receiptDate: 'desc' }, { receiptNo: 'desc' }],
      take: 500,
      include: { customer: { select: { code: true, name: true } }, _count: { select: { allocations: true } } },
    });
  }

  async createReceipt(b: ReceiptBody, user: AuthUser) {
    const { customer, company } = await this.customerCompany(b.customerId, b.companyId);
    const gross = money(D(b.amount).add(b.tdsAmount).add(b.deductionAmount).add(b.roundOff));
    const allocated = b.allocations.reduce((s, a) => s.add(a.amount), D(0));
    if (allocated.gt(gross)) throw new BadRequestError(`Allocated ${money(allocated)} is more than amount + TDS + deductions ${gross}`);
    const ids = b.allocations.map((a) => a.invoiceId);
    if (new Set(ids).size !== ids.length) throw new BadRequestError('Same invoice twice in allocations');

    const receipt = await prisma.$transaction(async (tx) => {
      if (ids.length) {
        // Lock the invoices so two receipts can't over-pay the same one.
        await lockRows(tx, 'Invoice', ids);
        const open = new Map((await invoiceOutstanding(tx, { id: { in: ids }, customerId: customer.id, companyId: company.id })).map((o) => [o.id, o]));
        for (const a of b.allocations) {
          const o = open.get(a.invoiceId);
          if (!o) throw new BadRequestError('Invoice not found for this customer and company, or it is cancelled');
          if (D(a.amount).gt(o.outstanding)) throw new BadRequestError(`${o.invoiceNo}: only ${o.outstanding} is outstanding`);
        }
      }
      if (b.bankAccountId) await checkBankAccount(tx, b.bankAccountId, company.id);
      const receiptNo = await nextNumber(tx, `RC/${company.code}/`, 5);
      return tx.receipt.create({
        data: {
          receiptNo, receiptDate: b.receiptDate, companyId: company.id, customerId: customer.id,
          amount: money(b.amount), tdsAmount: money(b.tdsAmount), deductionAmount: money(b.deductionAmount), roundOff: money(b.roundOff),
          gatewayType: b.gatewayType, chequeDate: b.chequeDate, against: b.against ?? (b.allocations.length ? 'INVOICE' : undefined),
          mode: b.mode, reference: b.reference, notes: b.notes, bankAccountId: b.bankAccountId ?? null,
          createdById: user.id,
          allocations: { create: b.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: money(a.amount) })) },
        },
      });
    });
    await audit(prisma, user.id, 'receipt', receipt.id, 'create');
    return this.getReceipt(receipt.id);
  }

  async getReceipt(id: string) {
    const r = await prisma.receipt.findFirst({
      where: { OR: [{ id }, { receiptNo: id }] },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        company: { select: { id: true, code: true, name: true } },
        allocations: { include: { invoice: { select: { invoiceNo: true, invoiceDate: true, total: true } } } },
      },
    });
    if (!r) throw new NotFoundError('Receipt not found');
    return r;
  }

  async cancelReceipt(id: string, reason: string, user: AuthUser) {
    const r = await this.getReceipt(id);
    if (r.status === 'CANCELLED') throw new BadRequestError('Already cancelled');
    await prisma.$transaction(async (tx) => {
      await tx.receipt.update({ where: { id: r.id }, data: { status: 'CANCELLED' } });
      // A wallet recharge receipt takes its money back out of the wallet.
      const recharge = await tx.walletTxn.findFirst({ where: { receiptId: r.id, type: 'RECHARGE' } });
      if (recharge) {
        await moveWallet(tx, { customerId: r.customerId, type: 'ADJUST', amount: D(recharge.amount).neg(), receiptId: r.id, remarks: `Recharge receipt ${r.receiptNo} cancelled: ${reason}`, userId: user.id, allowNegative: true });
      }
    });
    await audit(prisma, user.id, 'receipt', r.id, 'cancel', { reason });
    return this.getReceipt(r.id);
  }

  // ---------- credit / debit notes ----------

  listNotes(q: NoteListQuery) {
    return prisma.customerNote.findMany({
      where: { customerId: q.customerId, status: q.status, kind: q.kind, ...dateRange('noteDate', q) },
      orderBy: [{ noteDate: 'desc' }, { noteNo: 'desc' }],
      take: 500,
      include: { customer: { select: { code: true, name: true } }, invoice: { select: { invoiceNo: true } } },
    });
  }

  async createNote(b: NoteBody, user: AuthUser) {
    const { customer, company: defaultCompany } = await this.customerCompany(b.customerId);
    let company = defaultCompany;
    let rate = gstRate();
    let sameState = !!customer.state && norm(customer.state) === norm(defaultCompany.state);
    // A note against one AWB: the AWB must be this customer's.
    let awb: string | undefined;
    if (b.awbNo) {
      const s = await prisma.shipment.findFirst({ where: { OR: [{ awbNo: b.awbNo.toUpperCase() }, { forwardingNo: b.awbNo }] }, select: { awbNo: true, customerId: true } });
      if (!s || s.customerId !== customer.id) throw new BadRequestError(`AWB ${b.awbNo} not found for this customer`);
      awb = s.awbNo;
    }
    const note = await prisma.$transaction(async (tx) => {
      if (b.invoiceId) {
        await lockRows(tx, 'Invoice', [b.invoiceId]);
        const inv = await tx.invoice.findUnique({ where: { id: b.invoiceId }, include: { company: true } });
        if (!inv || inv.customerId !== customer.id || inv.status !== 'FINAL') throw new BadRequestError('Invoice not found for this customer, or it is cancelled');
        // A note follows the tax treatment of the invoice it corrects.
        company = inv.company;
        rate = Number(inv.gstRate);
        sameState = D(inv.igst).eq(0) && D(inv.cgst).gt(0);
      }
      const gst = computeGst(money(b.taxableAmount), rate, sameState);
      if (b.invoiceId && b.kind === 'CREDIT') {
        const [o] = await invoiceOutstanding(tx, { id: b.invoiceId });
        if (gst.total.gt(o.outstanding)) throw new BadRequestError(`Credit note ${gst.total} is more than the ${o.outstanding} outstanding on ${o.invoiceNo}`);
      }
      const noteNo = await nextNumber(tx, `${b.kind === 'CREDIT' ? 'CN' : 'DN'}/${company.code}/`, 5);
      return tx.customerNote.create({
        data: {
          noteNo, kind: b.kind, noteDate: b.noteDate, companyId: company.id, customerId: customer.id, invoiceId: b.invoiceId,
          reason: b.reason, category: b.category, awbNo: awb, taxableAmount: money(b.taxableAmount), gstRate: D(rate), ...gst, createdById: user.id,
        },
      });
    });
    await audit(prisma, user.id, 'note', note.id, 'create');
    await eInvoiceService.autoGenerate('note', note.id, user);
    return this.getNote(note.id);
  }

  async getNote(id: string) {
    const n = await prisma.customerNote.findFirst({
      where: { OR: [{ id }, { noteNo: id }] },
      include: {
        customer: true, company: true, invoice: { select: { id: true, invoiceNo: true, invoiceDate: true } },
        einvoice: { select: { status: true, irn: true, ackNo: true, ackDate: true, mode: true, error: true } },
      },
    });
    if (!n) throw new NotFoundError('Note not found');
    return n;
  }

  async cancelNote(id: string, reason: string, user: AuthUser) {
    const n = await this.getNote(id);
    if (n.status === 'CANCELLED') throw new BadRequestError('Already cancelled');
    if (await eInvoiceService.hasActiveIrn('note', n.id)) throw new BadRequestError('This note has an IRN. Cancel the IRN first (within 24 hours of generation).');
    if (n.kind === 'DEBIT' && n.invoiceId) {
      // Taking a debit note away must not leave the invoice over-paid.
      const [o] = await invoiceOutstanding(prisma, { id: n.invoiceId });
      if (o && D(o.outstanding).lt(n.total)) throw new BadRequestError('Receipts are already allocated against this debit note. Cancel those first.');
    }
    await prisma.customerNote.update({ where: { id: n.id }, data: { status: 'CANCELLED' } });
    await audit(prisma, user.id, 'note', n.id, 'cancel', { reason });
    return this.getNote(n.id);
  }

  // ---------- ledger / outstanding ----------

  async ledger(customerId: string, q: LedgerQuery) {
    const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, code: true, name: true, creditLimit: true } });
    if (!customer) throw new NotFoundError('Customer not found');
    const s = statement(await customerEntries(prisma, customerId), istStartOpt(q.from), istEndOpt(q.to));
    return { customer, from: q.from ?? null, to: q.to ?? null, ...s };
  }

  /** Rows of the ledger CSV (header, opening, entries, closing). */
  async ledgerCsv(customerId: string, q: LedgerQuery) {
    const l = await this.ledger(customerId, q);
    const rows: unknown[][] = [
      ['Date', 'Type', 'Ref', 'Narration', 'Debit', 'Credit', 'Balance'],
      ['', 'OPENING', '', '', '', '', l.opening],
      ...l.rows.map((r) => [r.date.toISOString().slice(0, 10), r.type, r.ref, r.narration ?? '', r.debit, r.credit, r.balance]),
      ['', 'CLOSING', '', '', l.totalDebit, l.totalCredit, l.closing],
    ];
    return { name: `ledger-${l.customer.code.replace(/[^A-Za-z0-9_-]/g, '')}.csv`, rows };
  }

  /** Customer ids that have an active opening balance or refund (these tables have no relation to Customer). */
  private async partiesWithOpening() {
    const [o, r] = await Promise.all([
      prisma.openingBalance.findMany({ where: { party: 'CUSTOMER', status: 'ACTIVE' }, select: { customerId: true } }),
      prisma.customerRefund.findMany({ where: { status: 'ACTIVE' }, select: { customerId: true } }),
    ]);
    return new Set([...o, ...r].map((x) => x.customerId).filter((x): x is string => !!x));
  }

  /** Customers in the outstanding report: with invoices, receipts, notes, an opening / refund, or unbilled AWBs. */
  private async outstandingCustomers(customerId: string | undefined, q: OutstandingQuery) {
    const select = { id: true, code: true, name: true, creditLimit: true, customerType: true, salesmanId: true, settings: true } as const;
    if (customerId) return prisma.customer.findMany({ where: { id: customerId }, select });
    const scope: Prisma.CustomerWhereInput = {
      ...(q.companyId ? { billingCompanyId: q.companyId } : {}),
      ...(q.salesmanId ? { salesmanId: q.salesmanId } : {}),
      ...(q.customerType ? { customerType: q.customerType } : {}),
      ...(q.hubId ? { originHubId: q.hubId } : {}),
      ...(q.active !== undefined ? { active: q.active } : {}),
    };
    // Counted per customer instead of `id IN (...)`: SQL Server takes at most 2100 parameters per query.
    const [rows, withOpening] = await Promise.all([
      prisma.customer.findMany({
        where: scope,
        select: {
          ...select,
          _count: { select: { invoices: true, receipts: true, notes: true, shipments: { where: { invoiceId: null, status: { not: 'CANCELLED' } } } } },
        },
        orderBy: { code: 'asc' },
      }),
      this.partiesWithOpening(),
    ]);
    return rows
      .filter((c) => c._count.invoices || c._count.receipts || c._count.notes || c._count.shipments || withOpening.has(c.id))
      .map(({ _count, ...c }) => c);
  }

  /**
   * Customer outstanding (ITD Outstanding): balance from the ledger up to `to`, unbilled AWBs
   * (count and value with GST), balance with and without unbilled, open-invoice ageing.
   * Filters: company, salesman, customer type, hub; exclude zero / negative balances.
   */
  async outstanding(customerId?: string, q: OutstandingQuery = { excludeZero: true, excludeNegative: false }) {
    const asOf = new Date();
    const until = q.to ? istEndOpt(q.to)! : undefined; // "Until" date; without it everything counts
    const unbilledWhere: Prisma.ShipmentWhereInput = {
      ...(customerId ? { customerId } : {}), invoiceId: null, status: { not: 'CANCELLED' }, paymentMode: 'CREDIT', ...(until ? { bookingDate: { lte: until } } : {}),
    };
    // A fixed number of queries for any number of customers (entries and unbilled are grouped by customer).
    const [openAll, customers, entries, unbilledRows] = await Promise.all([
      invoiceOutstanding(prisma, customerId ? { customerId } : {}),
      this.outstandingCustomers(customerId, q),
      entriesByCustomer(prisma, customerId),
      prisma.shipment.groupBy({ by: ['customerId'], where: unbilledWhere, _sum: { taxableAmount: true, nonTaxableAmount: true }, _count: true }),
    ]);
    const open = openAll.filter((o) => !o.outstanding.eq(0) && (!until || o.invoiceDate <= until));
    const openBy = new Map<string, typeof open>();
    for (const o of open) groupInto(openBy, o.customerId, o);
    const unbilledBy = new Map(unbilledRows.map((u) => [u.customerId, u]));
    const salesmanIds = [...new Set(customers.map((c) => c.salesmanId).filter((x): x is string => !!x))];
    const salesmen = new Map((await prisma.user.findMany({ where: { id: { in: salesmanIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));

    const all = customers.map((c) => {
      const mine = openBy.get(c.id) ?? [];
      const unb = unbilledBy.get(c.id);
      const st = statement(entries.get(c.id) ?? [], undefined, until);
      const unbilled = unbilledValue(unb?._sum ?? { taxableAmount: null, nonTaxableAmount: null });
      const invoicesOpen = money(mine.reduce((s, o) => s.add(o.outstanding), D(0)));
      const exposure = money(st.closing.add(unbilled));
      return {
        customer: { id: c.id, code: c.code, name: c.name, creditLimit: c.creditLimit, customerType: c.customerType },
        salesman: c.salesmanId ? salesmen.get(c.salesmanId) ?? null : null,
        debit: st.totalDebit,
        credit: st.totalCredit,
        balance: st.closing,
        invoicesOpen,
        // Receipts or credit notes not tied to an invoice ("on account").
        onAccount: money(invoicesOpen.sub(st.closing)),
        unbilledCount: unb?._count ?? 0,
        unbilled,
        exposure,
        balanceInclUnbilled: exposure,
        balanceExclUnbilled: st.closing,
        overLimit: D(c.creditLimit).gt(0) && exposure.gt(c.creditLimit),
        ageing: ageing(mine.map((o) => ({ date: o.invoiceDate, outstanding: o.outstanding })), until ?? asOf),
        invoices: customerId ? mine : undefined,
      };
    });
    // ITD customer switches "Don't show in outstanding report" / "... in unbilled or outstanding"
    const hidden = new Set(
      customers
        .filter((c) => switchOn(c.settings, 'dont_show_this_customer_in_outstanding_report') || switchOn(c.settings, 'dont_show_it_in_unbilled_or_outstanding'))
        .map((c) => c.id),
    );
    const rows = customerId
      ? all
      : all.filter((r) => !hidden.has(r.customer.id) && !(q.excludeZero && r.balance.eq(0) && r.unbilled.eq(0)) && !(q.excludeNegative && r.exposure.lt(0)));
    const total = (k: 'balance' | 'unbilled' | 'exposure' | 'debit' | 'credit') => money(rows.reduce((s, r) => s.add(r[k]), D(0)));
    return {
      asOf: until ?? asOf,
      rows,
      totals: { balance: total('balance'), unbilled: total('unbilled'), exposure: total('exposure'), debit: total('debit'), credit: total('credit'), unbilledCount: rows.reduce((n, r) => n + r.unbilledCount, 0) },
    };
  }
}

export const accountsService = new AccountsService();

/**
 * ITD Accounts screens that were missing: bank accounts + bank ledger, bank transfer,
 * customer refund, opening balances (customer and vendor), vendor credit / debit notes,
 * vendor outstanding.
 */
import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { csvObjects } from '../../../utils/csv';
import { istEndOpt, istStartOpt } from '../../../utils/dates';
import { D, money } from '../../../utils/money';
import { nextNumber } from '../../../utils/sequence';
import type { AuthUser } from '../../auth/auth.types';
import { computeGst } from '../../rates/rate-engine';
import { dateRange, groupInto } from '../accounts.helpers';
import { checkBankAccount } from '../bank';
import { type LedgerEntry, statement } from '../ledger';
import { vendorEntriesByVendor } from '../purchase/purchase.service';
import {
  openingBody,
  type BankBody,
  type FinanceListQuery,
  type OpeningBody,
  type RangeQuery,
  type RefundBody,
  type TransferBody,
  type UpdateBankBody,
  type VendorNoteBody,
} from './finance.validation';

/** Entries that are cancelled the same way (status ACTIVE -> CANCELLED). */
export type CancellableEntry = 'bankTransfer' | 'customerRefund' | 'openingBalance' | 'vendorNote';
type CancellableDelegate = {
  findUnique(args: { where: { id: string } }): Promise<{ status: string } | null>;
  update(args: { where: { id: string }; data: { status: 'CANCELLED' } }): Promise<unknown>;
};

const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

export class FinanceService {
  private async company(id: string) {
    const c = await prisma.company.findUnique({ where: { id } });
    if (!c) throw new BadRequestError('Company not found');
    return c;
  }

  // ---------- bank accounts ----------

  /**
   * Bank ledger entries of these accounts, by account id: money in on the debit side, money out on the
   * credit side. Five queries for any number of accounts.
   */
  private async bankEntries(accounts: { id: string; openingDate: Date; openingBalance: Parameters<typeof D>[0] }[]) {
    const ids = accounts.map((a) => a.id);
    const [receipts, payments, refunds, tin, tout] = await Promise.all([
      prisma.receipt.findMany({ where: { bankAccountId: { in: ids }, status: 'ACTIVE' }, include: { customer: { select: { code: true } } } }),
      prisma.vendorPayment.findMany({ where: { bankAccountId: { in: ids }, status: 'ACTIVE' }, include: { vendor: { select: { code: true } } } }),
      prisma.customerRefund.findMany({ where: { bankAccountId: { in: ids }, status: 'ACTIVE' } }),
      prisma.bankTransfer.findMany({ where: { toAccountId: { in: ids }, status: 'ACTIVE' } }),
      prisma.bankTransfer.findMany({ where: { fromAccountId: { in: ids }, status: 'ACTIVE' } }),
    ]);
    const map = new Map<string, LedgerEntry[]>();
    for (const a of accounts) {
      map.set(a.id, [
        { date: a.openingDate, type: 'OPENING', ref: 'Opening balance', id: a.id, debit: D(a.openingBalance).gt(0) ? D(a.openingBalance) : 0, credit: D(a.openingBalance).lt(0) ? D(a.openingBalance).neg() : 0 },
      ]);
    }
    for (const r of receipts) {
      groupInto(map, r.bankAccountId!, { date: r.receiptDate, type: 'RECEIPT', ref: r.receiptNo, id: r.id, narration: `From ${r.customer.code} ${r.mode}${r.reference ? ' ' + r.reference : ''}`, debit: r.amount, credit: 0 });
    }
    for (const t of tin) groupInto(map, t.toAccountId, { date: t.transferDate, type: 'TRANSFER_IN', ref: t.transferNo, id: t.id, narration: t.notes ?? 'Bank transfer in', debit: t.amount, credit: 0 });
    for (const p of payments) {
      groupInto(map, p.bankAccountId!, { date: p.paymentDate, type: 'PAYMENT', ref: p.paymentNo, id: p.id, narration: `To ${p.vendor.code} ${p.mode}${p.reference ? ' ' + p.reference : ''}`, debit: 0, credit: p.amount });
    }
    for (const r of refunds) groupInto(map, r.bankAccountId!, { date: r.refundDate, type: 'REFUND', ref: r.refundNo, id: r.id, narration: `Refund ${r.mode}`, debit: 0, credit: r.amount });
    for (const t of tout) groupInto(map, t.fromAccountId, { date: t.transferDate, type: 'TRANSFER_OUT', ref: t.transferNo, id: t.id, narration: t.notes ?? 'Bank transfer out', debit: 0, credit: t.amount });
    return map;
  }

  async bankAccounts() {
    const [rows, companies] = await Promise.all([
      prisma.bankAccount.findMany({ orderBy: [{ companyId: 'asc' }, { name: 'asc' }] }),
      prisma.company.findMany({ select: { id: true, code: true } }),
    ]);
    const code = new Map(companies.map((c) => [c.id, c.code]));
    const entries = rows.length ? await this.bankEntries(rows) : new Map<string, LedgerEntry[]>();
    return rows.map((a) => ({ ...a, companyCode: code.get(a.companyId), balance: statement(entries.get(a.id) ?? []).closing }));
  }

  async bankLedger(id: string, q: RangeQuery) {
    const account = await prisma.bankAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundError('Bank account not found');
    const entries = (await this.bankEntries([account])).get(id) ?? [];
    return { account, ...statement(entries, istStartOpt(q.from), istEndOpt(q.to)) };
  }

  async createBank(b: BankBody, u: AuthUser) {
    await this.company(b.companyId);
    if (await prisma.bankAccount.findFirst({ where: { companyId: b.companyId, accountNo: b.accountNo }, select: { id: true } })) {
      throw new BadRequestError('This account no. already exists for the company');
    }
    const a = await prisma.bankAccount.create({ data: { ...b, openingBalance: money(b.openingBalance) } });
    await audit(prisma, u.id, 'bank_account', a.id, 'create', b);
    return a;
  }

  async updateBank(id: string, b: UpdateBankBody, u: AuthUser) {
    const a = await prisma.bankAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundError('Bank account not found');
    if (b.companyId && b.companyId !== a.companyId) throw new BadRequestError('Company of a bank account cannot change');
    const row = await prisma.bankAccount.update({ where: { id }, data: { ...b, ...(b.openingBalance !== undefined ? { openingBalance: money(b.openingBalance) } : {}) } });
    await audit(prisma, u.id, 'bank_account', id, 'update', { before: a, after: b });
    return row;
  }

  // ---------- transfers ----------

  listTransfers(q: FinanceListQuery) {
    return prisma.bankTransfer.findMany({ where: { ...(q.status ? { status: q.status } : {}), ...dateRange('transferDate', q) }, orderBy: { transferDate: 'desc' }, take: 500 });
  }

  async createTransfer(b: TransferBody, u: AuthUser) {
    if (b.fromAccountId === b.toAccountId) throw new BadRequestError('From and to accounts must be different');
    const company = await this.company(b.companyId);
    const t = await prisma.$transaction(async (tx) => {
      await checkBankAccount(tx, b.fromAccountId, company.id);
      await checkBankAccount(tx, b.toAccountId, company.id);
      const transferNo = await nextNumber(tx, `BT/${company.code}/`, 5);
      return tx.bankTransfer.create({ data: { ...b, transferNo, amount: money(b.amount), createdById: u.id } });
    });
    await audit(prisma, u.id, 'bank_transfer', t.id, 'create', b);
    return t;
  }

  // ---------- refunds ----------

  async listRefunds(q: FinanceListQuery) {
    const rows = await prisma.customerRefund.findMany({
      where: { ...(q.status ? { status: q.status } : {}), ...(q.customerId ? { customerId: q.customerId } : {}), ...dateRange('refundDate', q) },
      orderBy: { refundDate: 'desc' },
      take: 500,
    });
    const customers = byId(await prisma.customer.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.customerId))] } }, select: { id: true, code: true, name: true } }));
    return rows.map((r) => ({ ...r, customer: customers.get(r.customerId) }));
  }

  async createRefund(b: RefundBody, u: AuthUser) {
    const [company, customer] = await Promise.all([this.company(b.companyId), prisma.customer.findUnique({ where: { id: b.customerId }, select: { id: true } })]);
    if (!customer) throw new BadRequestError('Customer not found');
    const r = await prisma.$transaction(async (tx) => {
      if (b.bankAccountId) await checkBankAccount(tx, b.bankAccountId, company.id);
      const refundNo = await nextNumber(tx, `RF/${company.code}/`, 5);
      return tx.customerRefund.create({ data: { ...b, refundNo, amount: money(b.amount), createdById: u.id } });
    });
    await audit(prisma, u.id, 'refund', r.id, 'create', b);
    return r;
  }

  // ---------- opening balances ----------

  async listOpenings(q: FinanceListQuery) {
    const rows = await prisma.openingBalance.findMany({ where: { ...(q.party ? { party: q.party } : {}), ...(q.status ? { status: q.status } : {}) }, orderBy: { createdAt: 'desc' }, take: 2000 });
    const [customers, vendors] = await Promise.all([
      prisma.customer.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.customerId).filter((x): x is string => !!x))] } }, select: { id: true, code: true, name: true } }),
      prisma.vendor.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.vendorId).filter((x): x is string => !!x))] } }, select: { id: true, code: true, name: true } }),
    ]);
    const c = byId(customers);
    const v = byId(vendors);
    const now = Date.now();
    return rows.map((r) => ({
      ...r,
      party_: r.customerId ? c.get(r.customerId) : r.vendorId ? v.get(r.vendorId) : undefined,
      agingDays: Math.floor((now - r.asOf.getTime()) / 86_400_000),
    }));
  }

  async createOpening(b: OpeningBody, u: AuthUser) {
    await this.company(b.companyId);
    if (b.party === 'CUSTOMER') {
      if (!b.customerId || !(await prisma.customer.findUnique({ where: { id: b.customerId }, select: { id: true } }))) throw new BadRequestError('Customer not found');
      b.vendorId = undefined;
    } else {
      if (!b.vendorId || !(await prisma.vendor.findUnique({ where: { id: b.vendorId }, select: { id: true } }))) throw new BadRequestError('Vendor not found');
      b.customerId = undefined;
    }
    const dup = await prisma.openingBalance.findFirst({
      where: { party: b.party, customerId: b.customerId ?? null, vendorId: b.vendorId ?? null, companyId: b.companyId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (dup) throw new BadRequestError('An opening balance already exists for this party and company. Cancel it first.');
    const o = await prisma.openingBalance.create({ data: { ...b, amount: money(b.amount), createdById: u.id } });
    await audit(prisma, u.id, 'opening_balance', o.id, 'create', b);
    return o;
  }

  /** CSV: party (customer/vendor), code, amount, date, company (code), notes. */
  async importOpenings(csv: string, u: AuthUser) {
    const rows = csvObjects(csv);
    const errors: { row: number; error: string }[] = [];
    let saved = 0;
    for (const [i, r] of rows.entries()) {
      try {
        const party = (r.party || 'customer').toUpperCase() as 'CUSTOMER' | 'VENDOR';
        const code = (r.code ?? '').toUpperCase();
        const company = await prisma.company.findFirst({ where: r.company ? { code: r.company.toUpperCase() } : {}, select: { id: true } });
        if (!company) throw new BadRequestError('Company not found');
        const id =
          party === 'VENDOR'
            ? (await prisma.vendor.findUnique({ where: { code }, select: { id: true } }))?.id
            : (await prisma.customer.findUnique({ where: { code }, select: { id: true } }))?.id;
        if (!id) throw new BadRequestError(`${party.toLowerCase()} ${code} not found`);
        const parsed = openingBody.safeParse({
          party, companyId: company.id, amount: r.amount, asOf: r.date, notes: r.notes || undefined, ...(party === 'VENDOR' ? { vendorId: id } : { customerId: id }),
        });
        if (!parsed.success) throw new BadRequestError(parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
        await this.createOpening(parsed.data, u);
        saved++;
      } catch (e) {
        errors.push({ row: i + 2, error: (e as Error)?.message || 'Failed' });
      }
    }
    return { rows: rows.length, saved, errors: errors.slice(0, 200) };
  }

  // ---------- vendor notes ----------

  async listVendorNotes(q: FinanceListQuery) {
    const rows = await prisma.vendorNote.findMany({
      where: { ...(q.status ? { status: q.status } : {}), ...(q.vendorId ? { vendorId: q.vendorId } : {}), ...dateRange('noteDate', q) },
      orderBy: { noteDate: 'desc' },
      take: 500,
    });
    const vendors = byId(await prisma.vendor.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.vendorId))] } }, select: { id: true, code: true, name: true } }));
    return rows.map((r) => ({ ...r, vendor: vendors.get(r.vendorId) }));
  }

  async createVendorNote(b: VendorNoteBody, u: AuthUser) {
    const [company, vendor, bill] = await Promise.all([
      this.company(b.companyId),
      prisma.vendor.findUnique({ where: { id: b.vendorId }, select: { id: true } }),
      b.billId ? prisma.purchaseBill.findUnique({ where: { id: b.billId }, select: { vendorId: true, status: true } }) : null,
    ]);
    if (!vendor) throw new BadRequestError('Vendor not found');
    if (b.billId && (!bill || bill.vendorId !== b.vendorId || bill.status !== 'ACTIVE')) throw new BadRequestError('Bill not found for this vendor');
    const gst = computeGst(money(b.taxableAmount), b.gstRate, b.taxType === 'CGST_SGST');
    const n = await prisma.$transaction(async (tx) => {
      const noteNo = await nextNumber(tx, `V${b.kind === 'CREDIT' ? 'CN' : 'DN'}/${company.code}/`, 5);
      return tx.vendorNote.create({
        data: {
          noteNo, kind: b.kind, noteDate: b.noteDate, vendorId: b.vendorId, companyId: company.id, billId: b.billId ?? null, reason: b.reason, category: b.category, awbNo: b.awbNo?.toUpperCase(),
          taxableAmount: money(b.taxableAmount), gstRate: b.gstRate, cgst: gst.cgst, sgst: gst.sgst, igst: gst.igst, total: gst.total, createdById: u.id,
        },
      });
    });
    await audit(prisma, u.id, 'vendor_note', n.id, 'create', b);
    return n;
  }

  /** Payable per vendor (bills, payments, notes, openings). Five queries for all vendors. */
  async vendorOutstanding() {
    const [vendors, entries] = await Promise.all([
      prisma.vendor.findMany({ orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } }),
      vendorEntriesByVendor(prisma),
    ]);
    const rows = vendors.map((v) => {
      const s = statement(entries.get(v.id) ?? []);
      return { vendor: v, billed: s.totalCredit, paid: s.totalDebit, payable: money(s.closing.neg()) };
    });
    const open = rows.filter((r) => !r.payable.eq(0) || r.billed.gt(0));
    return { rows: open, total: money(open.reduce((t, r) => t.add(r.payable), D(0))) };
  }

  /** Cancels any of the simple entries. */
  async cancel(kind: CancellableEntry, id: string, reason: string, u: AuthUser) {
    const model = prisma[kind] as unknown as CancellableDelegate;
    const row = await model.findUnique({ where: { id } });
    if (!row) throw new NotFoundError('Entry not found');
    if (row.status === 'CANCELLED') throw new BadRequestError('Already cancelled');
    await audit(prisma, u.id, kind, id, 'cancel', { reason });
    return model.update({ where: { id }, data: { status: 'CANCELLED' } });
  }
}

export const financeService = new FinanceService();

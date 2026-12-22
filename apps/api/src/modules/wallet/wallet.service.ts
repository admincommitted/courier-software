import { BadRequestError, NotFoundError } from '../../core/http';
import { prisma, type Prisma } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { D, money } from '../../utils/money';
import type { AuthUser } from '../auth/auth.types';
import { istDay, istRange } from '../reports/aggregate';
import { moveWallet, rechargeWallet } from './ledger';
import type { AdjustBody, RechargeBody, StatementQuery, WalletListQuery, WalletSettingsBody } from './wallet.validation';

const TYPE_LABEL: Record<string, string> = { RECHARGE: 'Recharge', DEBIT: 'Booking', REFUND: 'Refund', ADJUST: 'Adjustment' };

export type WalletStatement = Awaited<ReturnType<WalletService['statement']>>;

/**
 * Prepaid wallet. A recharge is also a receipt in accounts (so the ledger and
 * Tally see the money); bookings take from the balance and cancellations put
 * it back (see ./ledger).
 */
export class WalletService {
  private async customer(id: string) {
    const c = await prisma.customer.findFirst({
      where: { OR: [{ id }, { code: id.toUpperCase() }] },
      select: { id: true, code: true, name: true, walletEnabled: true, walletBalance: true, walletLowAlert: true, billingCompanyId: true },
    });
    if (!c) throw new NotFoundError('Customer not found');
    return c;
  }

  async list(q: WalletListQuery) {
    const where: Prisma.CustomerWhereInput = {
      ...(q.all === 'true' ? {} : { OR: [{ walletEnabled: true }, { walletTxns: { some: {} } }] }),
      ...(q.q ? { AND: [{ OR: [{ code: { contains: q.q } }, { name: { contains: q.q } }] }] } : {}),
    };
    const rows = await prisma.customer.findMany({
      where,
      orderBy: { code: 'asc' },
      take: 300,
      select: {
        id: true, code: true, name: true, walletEnabled: true, walletBalance: true, walletLowAlert: true,
        walletTxns: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, type: true, amount: true } },
      },
    });
    const list = rows.map(({ walletTxns, ...c }) => ({ ...c, low: D(c.walletLowAlert).gt(0) && D(c.walletBalance).lt(c.walletLowAlert), last: walletTxns[0] ?? null }));
    return {
      rows: list,
      totals: { balance: money(list.reduce((s, c) => s.add(c.walletBalance), D(0))), enabled: list.filter((c) => c.walletEnabled).length, low: list.filter((c) => c.low).length },
    };
  }

  /** Balance at the start of `from`, entries in the range, and the closing balance. */
  async statement(customerId: string, q: StatementQuery) {
    const c = await this.customer(customerId);
    const to = q.to ?? istDay(new Date());
    const from = q.from ?? istDay(new Date(Date.now() - 30 * 86_400_000));
    const range = istRange(from, to);
    const [before, entries] = await Promise.all([
      prisma.walletTxn.findFirst({ where: { customerId: c.id, createdAt: { lt: range.gte } }, orderBy: [{ createdAt: 'desc' }, { txnNo: 'desc' }], select: { balanceAfter: true } }),
      prisma.walletTxn.findMany({ where: { customerId: c.id, createdAt: range }, orderBy: [{ createdAt: 'asc' }, { txnNo: 'asc' }] }),
    ]);
    const added = entries.filter((e) => D(e.amount).gt(0)).reduce((s, e) => s.add(e.amount), D(0));
    const spent = entries.filter((e) => D(e.amount).lt(0)).reduce((s, e) => s.add(e.amount), D(0)).neg();
    const opening = D(before?.balanceAfter ?? 0);
    return {
      customer: { id: c.id, code: c.code, name: c.name },
      walletEnabled: c.walletEnabled,
      balance: c.walletBalance,
      lowAlert: c.walletLowAlert,
      low: D(c.walletLowAlert).gt(0) && D(c.walletBalance).lt(c.walletLowAlert),
      from,
      to,
      opening: money(opening),
      added: money(added),
      spent: money(spent),
      closing: entries.length ? entries[entries.length - 1].balanceAfter : money(opening),
      entries: entries.map((e) => ({
        id: e.id, txnNo: e.txnNo, type: e.type, label: TYPE_LABEL[e.type], amount: e.amount, balanceAfter: e.balanceAfter, awbNo: e.awbNo, remarks: e.remarks, receiptId: e.receiptId, createdAt: e.createdAt,
      })),
    };
  }

  /** Statement as a CSV download: file name and rows (header, opening, entries, closing). */
  statementCsv(st: WalletStatement) {
    const rows: unknown[][] = [
      ['Date', 'Time', 'Txn no', 'Type', 'AWB', 'Remarks', 'Credit', 'Debit', 'Balance'],
      [st.from, '', '', 'Opening balance', '', '', '', '', st.opening.toFixed(2)],
      ...st.entries.map((e) => {
        const a = D(e.amount);
        return [
          istDay(e.createdAt), new Date(e.createdAt.getTime() + 330 * 60_000).toISOString().slice(11, 16), e.txnNo, e.label, e.awbNo ?? '', e.remarks ?? '',
          a.gt(0) ? a.toFixed(2) : '', a.lt(0) ? a.neg().toFixed(2) : '', D(e.balanceAfter).toFixed(2),
        ];
      }),
      [st.to, '', '', 'Closing balance', '', '', st.added.toFixed(2), st.spent.toFixed(2), D(st.closing).toFixed(2)],
    ];
    return { name: `wallet-${st.customer.code}-${st.from}-to-${st.to}.csv`, rows };
  }

  async settings(customerId: string, b: WalletSettingsBody, user: AuthUser) {
    const c = await this.customer(customerId);
    await prisma.customer.update({ where: { id: c.id }, data: { walletEnabled: b.walletEnabled, walletLowAlert: money(b.walletLowAlert) } });
    await audit(prisma, user.id, 'customer', c.id, 'wallet_settings', b);
    return this.statement(c.id, {});
  }

  async recharge(customerId: string, b: RechargeBody, user: AuthUser) {
    const c = await this.customer(customerId);
    if (!c.walletEnabled) throw new BadRequestError(`Switch on the wallet for ${c.code} first`);
    const company = c.billingCompanyId ? await prisma.company.findUnique({ where: { id: c.billingCompanyId }, select: { id: true, code: true } }) : null;
    if (!company) throw new BadRequestError('Set a billing company on the customer first');
    const txn = await prisma.$transaction((tx) =>
      rechargeWallet(tx, {
        customerId: c.id, companyId: company.id, companyCode: company.code, amount: money(b.amount), mode: b.mode, reference: b.reference, notes: b.notes,
        receiptDate: b.receiptDate, userId: user.id, remarks: `${b.mode}${b.reference ? ` ${b.reference}` : ''}`,
      }),
    );
    await audit(prisma, user.id, 'customer', c.id, 'wallet_recharge', { amount: b.amount, receiptNo: txn.receiptNo });
    return txn;
  }

  /** Correction by staff; may take the balance below zero. Null when the amount rounds to 0. */
  async adjust(customerId: string, b: AdjustBody, user: AuthUser) {
    const c = await this.customer(customerId);
    const t = await prisma.$transaction((tx) => moveWallet(tx, { customerId: c.id, type: 'ADJUST', amount: money(b.amount), remarks: b.remarks, userId: user.id, allowNegative: true }));
    await audit(prisma, user.id, 'customer', c.id, 'wallet_adjust', b);
    return t;
  }
}

export const walletService = new WalletService();

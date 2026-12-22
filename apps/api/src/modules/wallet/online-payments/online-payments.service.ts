import { randomBytes } from 'node:crypto';
import { BadRequestError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../../core/http';
import { childLogger } from '../../../core/logger';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { D, money } from '../../../utils/money';
import type { AuthUser } from '../../auth/auth.types';
import { swOn } from '../../notifications/switch-map';
import { type Gateway, gatewayFromEnv, TestGateway } from '../gateway';
import { rechargeWallet } from '../ledger';
import { TOPUP_LIMITS, type OnlinePaymentListQuery, type TopupFailBody, type TopupVerifyBody } from './online-payments.validation';

const log = childLogger('online-payments');

type WebhookBody = {
  event?: string;
  payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; status: string; error_description?: string } } };
};

/**
 * Customer pays from the portal; the money lands in the wallet once the
 * gateway's signature checks out (from the checkout screen or the webhook,
 * whichever comes first; the other is then a no-op).
 */
export class OnlinePaymentsService {
  gateway: Gateway | null = gatewayFromEnv();

  status() {
    const g = this.gateway;
    return { enabled: !!g, gateway: g?.name ?? null, testMode: g?.name === 'test', min: TOPUP_LIMITS.min, max: TOPUP_LIMITS.max };
  }

  /** What the portal top-up screen shows; customer switch "Disable payment gateway" turns it off for that customer. */
  async info(customerId: string) {
    const st = this.status();
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { settings: true } });
    return swOn(c?.settings, 'disable_payment_gateway') ? { ...st, enabled: false, disabledForCustomer: true } : st;
  }

  private need() {
    if (!this.gateway) throw new ServiceUnavailableError('Online payment is not set up yet. Please pay by UPI / NEFT and share the UTR with our office.');
    return this.gateway;
  }

  async start(user: AuthUser, amount: number) {
    const g = this.need();
    const c = await prisma.customer.findUnique({ where: { id: user.customerId! }, include: { billingCompany: { select: { name: true } } } });
    if (!c || !c.active) throw new NotFoundError('Customer not found');
    if (!c.walletEnabled) throw new BadRequestError('Wallet is not switched on for your account. Please contact our office.');
    if (swOn(c.settings, 'disable_payment_gateway')) throw new BadRequestError('Online payment is not available for your account. Please pay by UPI / NEFT and share the UTR with our office.');
    const paise = Math.round(money(amount).mul(100).toNumber());
    const receipt = `W-${c.code}-${Date.now().toString(36)}`.slice(0, 40);
    let order;
    try {
      order = await g.createOrder(paise, receipt, { customer: c.code, purpose: 'wallet' });
    } catch (e) {
      log.warn({ customer: c.code, err: (e as Error).message }, `Order failed for ${c.code}`);
      throw new BadRequestError('Could not start the payment. Please try again in a minute.');
    }
    await prisma.onlinePayment.create({ data: { customerId: c.id, gateway: g.name, orderId: order.orderId, amount: money(amount), createdById: user.id } });
    return {
      ...order,
      amount: money(amount),
      name: c.billingCompany?.name ?? 'Wallet recharge',
      description: `Wallet recharge for ${c.code}`,
      prefill: { name: c.contactPerson ?? c.name, email: c.email ?? '', contact: c.phone ?? '' },
    };
  }

  /** Test gateway only: what a successful payment would return to the checkout screen. */
  async testPay(user: AuthUser, orderId: string) {
    const g = this.need();
    if (!(g instanceof TestGateway)) throw new ForbiddenError('Only in test mode');
    const p = await prisma.onlinePayment.findUnique({ where: { orderId }, select: { customerId: true } });
    if (!p || p.customerId !== user.customerId) throw new NotFoundError('Payment not found');
    const paymentId = `test_pay_${randomBytes(8).toString('hex')}`;
    return { orderId, paymentId, signature: g.sign(orderId, paymentId) };
  }

  /** From the checkout screen: signature over order id + payment id. */
  async verify(user: AuthUser, b: TopupVerifyBody) {
    const g = this.need();
    const p = await prisma.onlinePayment.findUnique({ where: { orderId: b.orderId }, select: { id: true, orderId: true, customerId: true } });
    if (!p || p.customerId !== user.customerId) throw new NotFoundError('Payment not found');
    if (!g.verifyPayment(b.orderId, b.paymentId, b.signature)) {
      await prisma.onlinePayment.updateMany({ where: { id: p.id, status: 'CREATED' }, data: { status: 'FAILED', error: 'Signature did not match' } });
      throw new BadRequestError('Payment could not be verified. If money was taken, it will be added automatically or refunded by the bank.');
    }
    return this.credit(p.orderId, b.paymentId, null, user.id);
  }

  /** Razorpay webhook (payment.captured / order.paid). Raw body is signed with the webhook secret. */
  async webhook(raw: Buffer | undefined, signature: string | undefined) {
    const g = this.gateway;
    if (!g || g.name !== 'razorpay' || !raw || !signature || !g.verifyWebhook(raw, signature)) throw new BadRequestError('Bad signature');
    const body = JSON.parse(raw.toString('utf8')) as WebhookBody;
    const pay = body.payload?.payment?.entity;
    if (!pay?.order_id) return { ok: true, ignored: true };
    if (body.event === 'payment.failed') {
      await prisma.onlinePayment.updateMany({ where: { orderId: pay.order_id, status: 'CREATED' }, data: { status: 'FAILED', error: pay.error_description ?? 'Payment failed' } });
      return { ok: true };
    }
    if (body.event !== 'payment.captured' && body.event !== 'order.paid') return { ok: true, ignored: true };
    await this.credit(pay.order_id, pay.id, pay.amount, null);
    return { ok: true };
  }

  async fail(user: AuthUser, b: TopupFailBody) {
    const r = await prisma.onlinePayment.updateMany({
      where: { orderId: b.orderId, customerId: user.customerId!, status: 'CREATED' },
      data: { status: 'FAILED', error: b.reason?.slice(0, 300) ?? 'Cancelled by customer' },
    });
    return { ok: true, updated: r.count };
  }

  /** Adds the money once: the first caller moves the row to PAID, any repeat finds it already paid. */
  private async credit(orderId: string, paymentId: string, amountPaise: number | null, userId: string | null) {
    const done = await prisma.$transaction(async (tx) => {
      const p = await tx.onlinePayment.findUnique({ where: { orderId } });
      if (!p) throw new NotFoundError('Payment not found');
      if (p.status === 'PAID') return { payment: p, fresh: false };
      if (amountPaise !== null && amountPaise !== Math.round(D(p.amount).mul(100).toNumber())) throw new BadRequestError('Amount does not match the order');
      const claimed = await tx.onlinePayment.updateMany({ where: { id: p.id, status: { in: ['CREATED', 'FAILED'] } }, data: { status: 'PAID', paymentId, paidAt: new Date(), error: null } });
      if (claimed.count !== 1) return { payment: await tx.onlinePayment.findUniqueOrThrow({ where: { id: p.id } }), fresh: false };
      const c = await tx.customer.findUniqueOrThrow({ where: { id: p.customerId }, include: { billingCompany: true } });
      const company = c.billingCompany ?? (await tx.company.findFirst({ where: { active: true }, orderBy: { code: 'asc' } }));
      if (!company) throw new BadRequestError('No billing company');
      const label = p.gateway === 'razorpay' ? 'Online (Razorpay)' : 'Online (test)';
      const t = await rechargeWallet(tx, {
        customerId: c.id, companyId: company.id, companyCode: company.code, amount: D(p.amount), mode: 'OTHER', reference: paymentId,
        notes: label, userId: userId ?? p.createdById, remarks: `${label} ${paymentId}`,
      });
      const payment = await tx.onlinePayment.update({ where: { id: p.id }, data: { receiptId: t.receiptId, walletTxnId: t.id } });
      return { payment, fresh: true };
    });
    if (done.fresh) {
      await audit(prisma, userId ?? done.payment.createdById ?? undefined, 'customer', done.payment.customerId, 'wallet_online_recharge', { orderId, paymentId, amount: done.payment.amount });
    }
    const balance = (await prisma.customer.findUnique({ where: { id: done.payment.customerId }, select: { walletBalance: true } }))?.walletBalance;
    return { status: done.payment.status, amount: done.payment.amount, paymentId: done.payment.paymentId, balance, alreadyAdded: !done.fresh };
  }

  async list(q: OnlinePaymentListQuery, customerId?: string) {
    const rows = await prisma.onlinePayment.findMany({
      where: { ...(customerId ? { customerId } : q.customerId ? { customerId: q.customerId } : {}), ...(q.status ? { status: q.status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const customers = await prisma.customer.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.customerId))] } }, select: { id: true, code: true, name: true } });
    const who = new Map(customers.map((c) => [c.id, c]));
    return rows.map((r) => ({ ...r, customer: who.get(r.customerId) ?? null }));
  }
}

export const onlinePaymentsService = new OnlinePaymentsService();

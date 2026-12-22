import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as online from './online-payments/online-payments.controller';
import { onlinePaymentListQuery, topupFailBody, topupStartBody, topupVerifyBody } from './online-payments/online-payments.validation';
import * as wallet from './wallet.controller';
import { adjustBody, rechargeBody, statementQuery, walletListQuery, walletSettingsBody } from './wallet.validation';

/** Razorpay calls this (no login); set its URL and secret in the Razorpay dashboard (Webhooks). Signed raw body: req.rawBody. */
export const walletPublicRoutes = Router();
walletPublicRoutes.post('/payments/razorpay/webhook', online.razorpayWebhook);

/** /api/wallets (staff), /api/portal/wallet (customer), /api/portal/wallet/topup (online recharge), /api/online-payments (staff). */
const router = Router();

router.get('/wallets', requirePermission('accounts:view'), validate({ query: walletListQuery }), wallet.list);
router.get('/wallets/:customerId', requirePermission('accounts:view'), validate({ query: statementQuery }), wallet.statement);
router.get('/wallets/:customerId/statement.csv', requirePermission('accounts:export'), validate({ query: statementQuery }), wallet.statementCsv);
router.put('/wallets/:customerId/settings', requirePermission('accounts:update'), validate({ body: walletSettingsBody }), wallet.settings);
router.post('/wallets/:customerId/recharge', requirePermission('accounts:create'), validate({ body: rechargeBody }), wallet.recharge);
router.post('/wallets/:customerId/adjust', requirePermission('accounts:update'), validate({ body: adjustBody }), wallet.adjust);

const portal = [requirePortalUser, requirePermission('portal:use')];
router.get('/portal/wallet', ...portal, validate({ query: statementQuery }), wallet.portalStatement);
router.get('/portal/wallet/statement.csv', ...portal, validate({ query: statementQuery }), wallet.portalStatementCsv);

router.get('/portal/wallet/topup', ...portal, online.topupInfo);
router.get('/portal/wallet/topup/history', ...portal, online.topupHistory);
router.post('/portal/wallet/topup', ...portal, validate({ body: topupStartBody }), online.topupStart);
router.post('/portal/wallet/topup/verify', ...portal, validate({ body: topupVerifyBody }), online.topupVerify);
router.post('/portal/wallet/topup/failed', ...portal, validate({ body: topupFailBody }), online.topupFailed);
router.post('/portal/wallet/topup/:orderId/test-pay', ...portal, online.topupTestPay);

router.get('/online-payments', requirePermission('accounts:view'), validate({ query: onlinePaymentListQuery }), online.list);
router.get('/online-payments/status', requirePermission('accounts:view'), online.status);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../../middlewares/auth.middleware';
import { validate } from '../../../middlewares/validate.middleware';
import { ledgerQuery, reasonBody } from '../accounts.validation';
import * as purchase from './purchase.controller';
import { billBody, billListQuery, paymentBody, paymentListQuery, recoQuery } from './purchase.validation';

/** /api/purchase-bills, /api/vendor-payments, /api/vendors/:id/ledger. */
const router = Router();

router.get('/purchase-bills', requirePermission('purchase:view'), validate({ query: billListQuery }), purchase.listBills);
router.post('/purchase-bills', requirePermission('purchase:create'), validate({ body: billBody }), purchase.createBill);
router.get('/purchase-bills/:id', requirePermission('purchase:view'), purchase.getBill);
router.get('/purchase-bills/:id/reco', requirePermission('purchase:view'), validate({ query: recoQuery }), purchase.reco);
router.post('/purchase-bills/:id/cancel', requirePermission('purchase:delete'), validate({ body: reasonBody }), purchase.cancelBill);

router.get('/vendor-payments', requirePermission('purchase:view'), validate({ query: paymentListQuery }), purchase.listPayments);
router.post('/vendor-payments', requirePermission('purchase:create'), validate({ body: paymentBody }), purchase.createPayment);
router.post('/vendor-payments/:id/cancel', requirePermission('purchase:delete'), validate({ body: reasonBody }), purchase.cancelPayment);

router.get('/vendors/:id/ledger', requirePermission('purchase:view'), validate({ query: ledgerQuery }), purchase.vendorLedger);

export default router;

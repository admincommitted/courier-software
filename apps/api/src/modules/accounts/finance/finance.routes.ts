import { Router } from 'express';
import { requirePermission } from '../../../middlewares/auth.middleware';
import { validate } from '../../../middlewares/validate.middleware';
import * as finance from './finance.controller';
import {
  bankBody,
  cancelBody,
  financeListQuery,
  openingBody,
  openingImportBody,
  rangeQuery,
  refundBody,
  transferBody,
  updateBankBody,
  vendorNoteBody,
} from './finance.validation';

/** /api/bank-accounts, /api/bank-transfers, /api/refunds, /api/opening-balances, /api/vendor-notes, /api/vendor-outstanding. */
const router = Router();

router.get('/bank-accounts', requirePermission('accounts:view'), finance.listBanks);
router.post('/bank-accounts', requirePermission('accounts:create'), validate({ body: bankBody }), finance.createBank);
router.patch('/bank-accounts/:id', requirePermission('accounts:update'), validate({ body: updateBankBody }), finance.updateBank);
router.get('/bank-accounts/:id/ledger', requirePermission('accounts:view'), validate({ query: rangeQuery }), finance.bankLedger);

router.get('/bank-transfers', requirePermission('accounts:view'), validate({ query: financeListQuery }), finance.listTransfers);
router.post('/bank-transfers', requirePermission('accounts:create'), validate({ body: transferBody }), finance.createTransfer);
router.post('/bank-transfers/:id/cancel', requirePermission('accounts:delete'), validate({ body: cancelBody }), finance.cancelTransfer);

router.get('/refunds', requirePermission('accounts:view'), validate({ query: financeListQuery }), finance.listRefunds);
router.post('/refunds', requirePermission('accounts:create'), validate({ body: refundBody }), finance.createRefund);
router.post('/refunds/:id/cancel', requirePermission('accounts:delete'), validate({ body: cancelBody }), finance.cancelRefund);

router.get('/opening-balances', requirePermission('accounts:view'), validate({ query: financeListQuery }), finance.listOpenings);
router.post('/opening-balances', requirePermission('accounts:create'), validate({ body: openingBody }), finance.createOpening);
router.post('/opening-balances/import', requirePermission('accounts:import'), validate({ body: openingImportBody }), finance.importOpenings);
router.post('/opening-balances/:id/cancel', requirePermission('accounts:delete'), validate({ body: cancelBody }), finance.cancelOpening);

router.get('/vendor-notes', requirePermission('purchase:view'), validate({ query: financeListQuery }), finance.listVendorNotes);
router.post('/vendor-notes', requirePermission('purchase:create'), validate({ body: vendorNoteBody }), finance.createVendorNote);
router.post('/vendor-notes/:id/cancel', requirePermission('purchase:delete'), validate({ body: cancelBody }), finance.cancelVendorNote);

router.get('/vendor-outstanding', requirePermission('purchase:view'), finance.vendorOutstanding);

export default router;

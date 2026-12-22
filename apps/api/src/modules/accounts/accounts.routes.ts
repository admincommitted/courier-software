import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as accounts from './accounts.controller';
import { ledgerQuery, noteBody, noteListQuery, outstandingQuery, reasonBody, receiptBody, receiptListQuery } from './accounts.validation';
import financeRoutes from './finance/finance.routes';
import purchaseRoutes from './purchase/purchase.routes';
import vendorCostRoutes from './vendor-cost/vendor-cost.routes';

/**
 * /api/receipts, /api/notes, /api/accounts/* (customer side), plus the inner modules:
 * finance (bank accounts, transfers, refunds, opening balances, vendor notes, vendor outstanding),
 * purchase (purchase bills, vendor payments, vendor ledger) and vendor-cost (actual AWB cost and its reports).
 */
const router = Router();

router.get('/receipts', requirePermission('accounts:view'), validate({ query: receiptListQuery }), accounts.listReceipts);
router.post('/receipts', requirePermission('accounts:create'), validate({ body: receiptBody }), accounts.createReceipt);
router.get('/receipts/:id', requirePermission('accounts:view'), accounts.getReceipt);
router.post('/receipts/:id/cancel', requirePermission('accounts:delete'), validate({ body: reasonBody }), accounts.cancelReceipt);

router.get('/notes', requirePermission('accounts:view'), validate({ query: noteListQuery }), accounts.listNotes);
router.post('/notes', requirePermission('accounts:create'), validate({ body: noteBody }), accounts.createNote);
router.get('/notes/:id', requirePermission('accounts:view'), accounts.getNote);
router.post('/notes/:id/cancel', requirePermission('accounts:delete'), validate({ body: reasonBody }), accounts.cancelNote);

router.get('/accounts/outstanding', requirePermission('accounts:view'), validate({ query: outstandingQuery }), accounts.outstanding);
router.get('/accounts/customers/:id/outstanding', requirePermission('accounts:view'), accounts.customerOutstanding);
router.get('/accounts/customers/:id/ledger', requirePermission('accounts:view'), validate({ query: ledgerQuery }), accounts.ledger);
router.get('/accounts/customers/:id/ledger.csv', requirePermission('accounts:export'), validate({ query: ledgerQuery }), accounts.ledgerCsv);

router.use(financeRoutes);
router.use(purchaseRoutes);
router.use(vendorCostRoutes);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { customInvoiceBody } from './custom-invoices/custom-invoices.validation';
import * as customInvoices from './custom-invoices/custom-invoices.controller';
import * as invoices from './invoices.controller';
import { createInvoiceBody, listInvoicesQuery, lockAllBody, periodBody, printQuery, reasonBody } from './invoices.validation';

/** /api/invoices and /api/custom-invoices (print layouts), signed-in staff. */
const router = Router();

// fixed paths before "/invoices/:id"
router.get('/invoices', requirePermission('invoice:view'), validate({ query: listInvoicesQuery }), invoices.list);
router.post('/invoices/preview', requirePermission('invoice:create'), validate({ body: periodBody }), invoices.preview);
router.post('/invoices/lock-all', requirePermission('invoice:update'), validate({ body: lockAllBody }), invoices.lockAll);
router.post('/invoices', requirePermission('invoice:create'), validate({ body: createInvoiceBody }), invoices.create);
router.get('/invoices/:id', requirePermission('invoice:view'), invoices.get);
router.get('/invoices/:id/print', requirePermission('invoice:view'), validate({ query: printQuery }), invoices.print);
router.post('/invoices/:id/lock', requirePermission('invoice:update'), invoices.lock);
router.post('/invoices/:id/unlock', requirePermission('invoice:unlock'), validate({ body: reasonBody }), invoices.unlock);
router.post('/invoices/:id/cancel', requirePermission('invoice:unlock'), validate({ body: reasonBody }), invoices.cancel);

router.get('/custom-invoices/catalog', requirePermission('invoice:view'), customInvoices.catalog);
router.get('/custom-invoices', requirePermission('invoice:view'), customInvoices.list);
router.get('/custom-invoices/:id', requirePermission('invoice:view'), customInvoices.get);
router.post('/custom-invoices', requirePermission('invoice:update'), validate({ body: customInvoiceBody }), customInvoices.create);
router.put('/custom-invoices/:id', requirePermission('invoice:update'), validate({ body: customInvoiceBody }), customInvoices.update);

export default router;

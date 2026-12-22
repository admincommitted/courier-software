import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as billing from './billing.controller';
import { autoRunBody, billingSettingsBody, deletedQuery } from './billing.validation';

/** Customer billing settings, the auto invoice run, and the deleted-records report (signed-in). */
const router = Router();

router.get('/customers/:id/billing-settings', requirePermission('customers:view'), billing.getSettings);
router.put('/customers/:id/billing-settings', requirePermission('customers:update'), validate({ body: billingSettingsBody }), billing.saveSettings);
router.post('/invoices/auto-run', requirePermission('invoice:create'), validate({ body: autoRunBody }), billing.autoRun);
router.get('/reports/deleted-records', requirePermission('reports:view'), validate({ query: deletedQuery }), billing.deletedRecords);
router.get('/reports/deleted-records.csv', requirePermission('reports:export'), validate({ query: deletedQuery }), billing.deletedRecordsCsv);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as cash from './cash/cash.controller';
import { cashEntryBody, cashReportQuery, dayQuery, handoverBody, receiveBody } from './cash/cash.validation';
import * as field from './field.controller';

/** /api/field: the field app (own work and cash, any signed-in user) and the office cash report. */
const router = Router();

router.get('/field/work', field.work);

// Field staff: always their own entries, so no extra permission.
router.post('/field/cash', validate({ body: cashEntryBody }), cash.addEntry);
router.delete('/field/cash/:id', cash.removeEntry);
router.get('/field/day', validate({ query: dayQuery }), cash.myDay);
router.post('/field/handover', validate({ body: handoverBody }), cash.handover);

// Office side.
router.get('/field/cash-report', requirePermission('accounts:view'), validate({ query: cashReportQuery }), cash.report);
router.get('/field/cash-report/:userId/day', requirePermission('accounts:view'), validate({ query: dayQuery }), cash.staffDay);
router.get('/field/cash-report.csv', requirePermission('accounts:export'), validate({ query: cashReportQuery }), cash.reportCsv);
router.post('/field/handovers/:id/receive', requirePermission('accounts:update'), validate({ body: receiveBody }), cash.receive);

export default router;

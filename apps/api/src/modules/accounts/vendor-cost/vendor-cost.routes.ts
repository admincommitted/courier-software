import { Router } from 'express';
import { requirePermission } from '../../../middlewares/auth.middleware';
import { validate } from '../../../middlewares/validate.middleware';
import * as vendorCost from './vendor-cost.controller';
import { profitQuery, rangeQuery, vendorCostBody, vendorCostImportBody, weightQuery } from './vendor-cost.validation';

/** Actual vendor cost of AWBs (by hand, CSV import, purchase bills) and the reports built on it. */
const router = Router();

router.put('/shipments/:id/vendor-cost', requirePermission('awb.vendor:edit'), validate({ body: vendorCostBody }), vendorCost.save);
router.post('/purchase/vendor-costs/import', requirePermission('purchase:import'), validate({ body: vendorCostImportBody }), vendorCost.importCosts);

router.get('/reports/awb-profit', requirePermission('reports:profitability'), validate({ query: profitQuery }), vendorCost.awbProfit);
router.get('/reports/awb-profit.csv', requirePermission('reports:profitability'), validate({ query: profitQuery }), vendorCost.awbProfitCsv);
router.get('/reports/weight-difference', requirePermission('purchase:view'), validate({ query: weightQuery }), vendorCost.weightDifference);
router.get('/reports/weight-difference.csv', requirePermission('purchase:view'), validate({ query: weightQuery }), vendorCost.weightDifferenceCsv);
router.get('/reports/purchase-unbilled', requirePermission('purchase:view'), validate({ query: rangeQuery }), vendorCost.purchaseUnbilled);
router.get('/reports/purchase-unbilled.csv', requirePermission('purchase:view'), validate({ query: rangeQuery }), vendorCost.purchaseUnbilledCsv);

export default router;

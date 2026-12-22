import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as charges from './charges/charges.controller';
import { chargeMasterBody, salesBillingPreviewBody, updateChargeMasterBody } from './charges/charges.validation';
import * as rates from './rates.controller';
import { contractBody, contractListQuery, fscBody, fscListQuery, quoteBody, vendorCompareBody } from './rates.validation';
import * as weightRules from './weight-rules/weight-rules.controller';
import { listWeightRulesQuery, weightRuleBody } from './weight-rules/weight-rules.validation';

/** /api/rates (calculator, FSC master, rate contracts), /api/charge-master, /api/weight-rules (signed-in staff). */
const router = Router();

router.post('/rates/quote', requirePermission('contracts:view'), validate({ body: quoteBody }), rates.quote);
router.post('/rates/vendor-compare', requirePermission('awb.vendor:view'), validate({ body: vendorCompareBody }), rates.vendorCompare);

router.get('/rates/fsc', requirePermission('contracts:view'), validate({ query: fscListQuery }), rates.fscList);
router.post('/rates/fsc', requirePermission('contracts:create'), validate({ body: fscBody }), rates.fscCreate);
router.patch('/rates/fsc/:id', requirePermission('contracts:update'), validate({ body: fscBody }), rates.fscUpdate);
router.delete('/rates/fsc/:id', requirePermission('contracts:delete'), rates.fscDelete);

router.get('/rates/contracts', requirePermission('contracts:view'), validate({ query: contractListQuery }), rates.listContracts);
router.get('/rates/contracts/:id', requirePermission('contracts:view'), rates.getContract);
router.post('/rates/contracts', requirePermission('contracts:create'), validate({ body: contractBody }), rates.createContract);
router.patch('/rates/contracts/:id', requirePermission('contracts:update'), validate({ body: contractBody }), rates.updateContract);

// charge master; booking staff need the list for the Sales Billing tab
router.get('/charge-master', requirePermission('awb:view'), charges.list);
router.post('/charge-master/load-defaults', requirePermission('contracts:create'), charges.loadDefaults);
router.post('/charge-master', requirePermission('contracts:create'), validate({ body: chargeMasterBody }), charges.create);
router.patch('/charge-master/:id', requirePermission('contracts:update'), validate({ body: updateChargeMasterBody }), charges.update);
router.post('/rates/sales-billing/preview', requirePermission('awb:view'), validate({ body: salesBillingPreviewBody }), charges.preview);

router.get('/weight-rules', requirePermission('contracts:view'), validate({ query: listWeightRulesQuery }), weightRules.list);
router.post('/weight-rules', requirePermission('contracts:create'), validate({ body: weightRuleBody }), weightRules.create);
router.patch('/weight-rules/:id', requirePermission('contracts:update'), validate({ body: weightRuleBody }), weightRules.update);

export default router;

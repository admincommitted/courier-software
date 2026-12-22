import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as customerManifests from './customer-manifests/customer-manifests.controller';
import { createCustomerManifestBody, listCustomerManifestsQuery, portalCreateCustomerManifestBody, receiveBody } from './customer-manifests/customer-manifests.validation';
import * as masterEvents from './master-events/master-events.controller';
import { listMasterEventsQuery, masterEventBody } from './master-events/master-events.validation';
import * as spotRates from './spot-rates/spot-rates.controller';
import { listSpotRatesQuery, portalSpotRateBody, quoteBody, spotRateBody } from './spot-rates/spot-rates.validation';
import * as vendorComparisons from './vendor-comparisons/vendor-comparisons.controller';
import { comparisonBody, listComparisonsQuery } from './vendor-comparisons/vendor-comparisons.validation';
import * as weightBags from './weight-bags/weight-bags.controller';
import { bagWeightsBody, listWeightBagsQuery } from './weight-bags/weight-bags.validation';

/**
 * ITD operations pages (signed-in):
 *  - /customer-manifests (+ /portal/manifests): customer incoming transfer manifests
 *  - /spot-rates (+ /portal/spot-rates): spot rate requests
 *  - /master-events: tracking event on a MAWB copied to its AWBs
 *  - /weight-bags: airport scale weight of bags vs manifest weight
 *  - /vendor-comparisons: vendor weight / charge CSV vs our AWBs
 */
const router = Router();
const portal = [requirePermission('portal:use'), requirePortalUser];

// ---- customer incoming manifests (fixed paths before "/:id")
router.get('/customer-manifests', requirePermission('transfer:view'), validate({ query: listCustomerManifestsQuery }), customerManifests.list);
router.get('/customer-manifests/export.csv', requirePermission('transfer:export'), validate({ query: listCustomerManifestsQuery }), customerManifests.exportCsv);
router.get('/customer-manifests/available/:customerId', requirePermission('transfer:create'), customerManifests.available);
router.post('/customer-manifests', requirePermission('transfer:create'), validate({ body: createCustomerManifestBody }), customerManifests.create);
router.get('/customer-manifests/:id', requirePermission('transfer:view'), customerManifests.get);
router.post('/customer-manifests/:id/receive', requirePermission('awb:inscan'), validate({ body: receiveBody }), customerManifests.receive);
router.post('/customer-manifests/:id/receive-all', requirePermission('awb:inscan'), customerManifests.receiveAll);
router.post('/customer-manifests/:id/cancel', requirePermission('transfer:update'), customerManifests.cancel);

router.get('/portal/manifests', ...portal, validate({ query: listCustomerManifestsQuery }), customerManifests.portalList);
router.get('/portal/manifests/available', ...portal, customerManifests.portalAvailable);
router.post('/portal/manifests', ...portal, validate({ body: portalCreateCustomerManifestBody }), customerManifests.portalCreate);
router.get('/portal/manifests/:id', ...portal, customerManifests.portalGet);
router.post('/portal/manifests/:id/cancel', ...portal, customerManifests.portalCancel);

// ---- spot rate requests
router.get('/spot-rates', requirePermission('awb:view'), validate({ query: listSpotRatesQuery }), spotRates.list);
router.post('/spot-rates', requirePermission('awb:create'), validate({ body: spotRateBody }), spotRates.create);
router.get('/spot-rates/:id', requirePermission('awb:view'), spotRates.get);
router.post('/spot-rates/:id/quote', requirePermission('contracts:update'), validate({ body: quoteBody }), spotRates.quote);
router.post('/spot-rates/:id/accept', requirePermission('awb:create'), spotRates.accept);
router.post('/spot-rates/:id/reject', requirePermission('awb:create'), spotRates.reject);
router.post('/spot-rates/:id/cancel', requirePermission('awb:update'), spotRates.cancel);

router.get('/portal/spot-rates', ...portal, spotRates.portalList);
router.post('/portal/spot-rates', ...portal, validate({ body: portalSpotRateBody }), spotRates.portalCreate);
router.post('/portal/spot-rates/:id/accept', ...portal, spotRates.accept);
router.post('/portal/spot-rates/:id/reject', ...portal, spotRates.reject);

// ---- master tracking events
router.get('/master-events', requirePermission('tracking:view'), validate({ query: listMasterEventsQuery }), masterEvents.list);
router.post('/master-events', requirePermission('tracking:create'), validate({ body: masterEventBody }), masterEvents.create);
router.delete('/master-events/:id', requirePermission('tracking:delete'), masterEvents.remove);

// ---- weight bags
router.get('/weight-bags', requirePermission('manifest:view'), validate({ query: listWeightBagsQuery }), weightBags.list);
router.get('/weight-bags/:manifestId', requirePermission('manifest:view'), weightBags.bags);
router.patch('/weight-bags/:manifestId', requirePermission('manifest:update'), validate({ body: bagWeightsBody }), weightBags.save);

// ---- vendor weight / charge comparison
router.get('/vendor-comparisons', requirePermission('purchase:view'), validate({ query: listComparisonsQuery }), vendorComparisons.list);
router.get('/vendor-comparisons/:id', requirePermission('purchase:view'), vendorComparisons.get);
router.get('/vendor-comparisons/:id/export.csv', requirePermission('purchase:export'), vendorComparisons.exportCsv);
router.post('/vendor-comparisons', requirePermission('purchase:import'), validate({ body: comparisonBody }), vendorComparisons.create);
router.delete('/vendor-comparisons/:id', requirePermission('purchase:delete'), vendorComparisons.remove);

export default router;

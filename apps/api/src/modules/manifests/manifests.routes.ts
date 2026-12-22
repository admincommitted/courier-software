import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as bags from './bags/bags.controller';
import { closeBagBody, createBagBody, listBagsQuery, scanBody } from './bags/bags.validation';
import * as manifests from './manifests.controller';
import { bagNoBody, chargeBody, listManifestsQuery, manifestBody, updateChargeBody, updateManifestBody } from './manifests.validation';
import * as split from './split/split.controller';
import { splitBody, updatePartBody } from './split/split.validation';

/** /api/bags, /api/manifests and the split-AWB endpoints under /api/shipments/:awb (signed-in staff). */
const router = Router();

// ---- bags
router.get('/bags', requirePermission('manifest:view'), validate({ query: listBagsQuery }), bags.list);
router.post('/bags', requirePermission('manifest:create'), validate({ body: createBagBody }), bags.create);
router.get('/bags/:id', requirePermission('manifest:view'), bags.get);
router.post('/bags/:id/scan', requirePermission('manifest:update'), validate({ body: scanBody }), bags.scan);
router.post('/bags/:id/remove', requirePermission('manifest:update'), validate({ body: scanBody }), bags.remove);
router.post('/bags/:id/close', requirePermission('manifest:update'), validate({ body: closeBagBody }), bags.close);

// ---- manifests (fixed paths before "/manifests/:id")
router.get('/manifests', requirePermission('manifest:view'), validate({ query: listManifestsQuery }), manifests.list);
router.get('/manifests/billing.csv', requirePermission('manifest:export'), validate({ query: listManifestsQuery }), manifests.billingCsv);
router.post('/manifests', requirePermission('manifest:create'), validate({ body: manifestBody }), manifests.create);
router.get('/manifests/:id', requirePermission('manifest:view'), manifests.get);
router.patch('/manifests/:id', requirePermission('manifest:update'), validate({ body: updateManifestBody }), manifests.update);
router.post('/manifests/:id/charges', requirePermission('manifest:update'), validate({ body: chargeBody }), manifests.addCharge);
router.patch('/manifests/:id/charges/:cid', requirePermission('manifest:update'), validate({ body: updateChargeBody }), manifests.updateCharge);
router.delete('/manifests/:id/charges/:cid', requirePermission('manifest:update'), manifests.removeCharge);
router.post('/manifests/:id/images/:kind', requirePermission('manifest:update'), uploadFile(), manifests.saveImage);
router.get('/manifests/:id/images/:kind', requirePermission('manifest:view'), manifests.image);
router.post('/manifests/:id/bags', requirePermission('manifest:update'), validate({ body: bagNoBody }), manifests.addBag);
router.post('/manifests/:id/bags/remove', requirePermission('manifest:update'), validate({ body: bagNoBody }), manifests.removeBag);
router.post('/manifests/:id/close', requirePermission('manifest:update'), manifests.close);
router.post('/manifests/:id/dispatch', requirePermission('manifest:update'), manifests.dispatch);
router.post('/manifests/:id/reopen', requirePermission('manifest:unlock'), manifests.reopen);
router.get('/manifests/:id/export.csv', requirePermission('manifest:export'), manifests.exportCsv);

// ---- split AWB (parts of one AWB bagged on their own)
router.get('/shipments/:awb/parts', requirePermission('awb:view'), split.parts);
router.post('/shipments/:awb/split', requirePermission('awb:split'), validate({ body: splitBody }), split.split);
router.delete('/shipments/:awb/split', requirePermission('awb:split'), split.unsplit);
router.patch('/shipments/:awb/parts/:partNo', requirePermission('awb:split'), validate({ body: updatePartBody }), split.updatePart);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as drs from './drs.controller';
import { awbNoBody, deliveryResultBody, drsBody, listDrsQuery } from './drs.validation';

/** /api/drs (delivery run sheets) and /api/shipments/:id/pod (signed-in staff). */
const router = Router();

router.get('/drs', requirePermission('drs:view'), validate({ query: listDrsQuery }), drs.list);
router.post('/drs', requirePermission('drs:create'), validate({ body: drsBody }), drs.create);
router.get('/drs/:id', requirePermission('drs:view'), drs.get);
router.post('/drs/:id/scan', requirePermission('drs:create'), validate({ body: awbNoBody }), drs.scan);
router.post('/drs/:id/remove', requirePermission('drs:create'), validate({ body: awbNoBody }), drs.remove);
router.post('/drs/:id/dispatch', requirePermission('drs:create'), drs.dispatch);
router.post('/drs/:id/items/:itemId/result', requirePermission('drs:update'), validate({ body: deliveryResultBody }), drs.result);
router.post('/drs/:id/items/:itemId/pod', requirePermission('drs:pod_upload'), uploadFile(), drs.uploadPod);
router.post('/drs/:id/close', requirePermission('drs:update'), drs.close);

router.get('/shipments/:id/pod', requirePermission('awb:view'), drs.downloadPod);

export default router;

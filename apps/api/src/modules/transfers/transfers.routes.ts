import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as transfers from './transfers.controller';
import { awbBody, createTransferBody, listTransfersQuery } from './transfers.validation';

/** /api/transfers: hub-to-hub transfer manifests. */
const router = Router();

// fixed paths before "/transfers/:id"
router.get('/transfers', requirePermission('transfer:view'), validate({ query: listTransfersQuery }), transfers.list);
router.get('/transfers/incoming-awbs', requirePermission('transfer:view'), transfers.incomingAwbs);
router.post('/transfers/receive', requirePermission('transfer:update'), validate({ body: awbBody }), transfers.receiveAny);
router.post('/transfers', requirePermission('transfer:create'), validate({ body: createTransferBody }), transfers.create);
router.get('/transfers/:id', requirePermission('transfer:view'), transfers.get);
router.post('/transfers/:id/scan', requirePermission('transfer:update'), validate({ body: awbBody }), transfers.add);
router.post('/transfers/:id/remove', requirePermission('transfer:update'), validate({ body: awbBody }), transfers.remove);
router.post('/transfers/:id/dispatch', requirePermission('transfer:update'), transfers.dispatch);
router.post('/transfers/:id/receive', requirePermission('transfer:update'), validate({ body: awbBody }), transfers.receive);
router.post('/transfers/:id/close-short', requirePermission('transfer:update'), transfers.closeShort);

export default router;

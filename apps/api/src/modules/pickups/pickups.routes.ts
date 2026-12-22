import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as pickups from './pickups.controller';
import { cancelPickupBody, listPickupsQuery, pickupBody, pickupResultBody, pickupSheetBody, pickupUpdateBody, sheetRowBody } from './pickups.validation';

/** /api/pickups and /api/pickup-sheets (signed-in staff). */
const router = Router();

router.get('/pickups', requirePermission('pickup:view'), validate({ query: listPickupsQuery }), pickups.list);
router.post('/pickups', requirePermission('pickup:create'), validate({ body: pickupBody }), pickups.create);
router.get('/pickups/:id', requirePermission('pickup:view'), pickups.get);
router.patch('/pickups/:id', requirePermission('pickup:update'), validate({ body: pickupUpdateBody }), pickups.update);
router.post('/pickups/:id/result', requirePermission('pickup:update'), validate({ body: pickupResultBody }), pickups.result);
router.post('/pickups/:id/cancel', requirePermission('pickup:delete'), validate({ body: cancelPickupBody }), pickups.cancel);

router.get('/pickup-sheets', requirePermission('pickup:view'), pickups.sheets);
router.post('/pickup-sheets', requirePermission('pickup:create'), validate({ body: pickupSheetBody }), pickups.createSheet);
router.get('/pickup-sheets/:id', requirePermission('pickup:view'), pickups.sheet);
router.patch('/pickup-sheets/:id/rows/:pickupId', requirePermission('pickup:update'), validate({ body: sheetRowBody }), pickups.sheetRow);
router.post('/pickup-sheets/:id/close', requirePermission('pickup:update'), pickups.closeSheet);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as tracking from './tracking.controller';
import { manualEventBody } from './tracking.validation';

/** /api/tracking (signed-in staff). */
const router = Router();

router.post('/tracking/shipments/:id/events', requirePermission('tracking:create'), validate({ body: manualEventBody }), tracking.addEvent);
router.post('/tracking/sync', requirePermission('tracking:update'), tracking.sync);

/** Public tracking page (no login). */
export const trackingPublicRoutes = Router();
trackingPublicRoutes.get('/tracking/public/:awbNo', tracking.publicTrack);

export default router;

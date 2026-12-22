import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as carriers from './carriers.controller';
import { mappingUpdateBody } from './carriers.validation';

/** /api/carriers: carrier adapters and the service -> carrier API mapping screen. */
const router = Router();

router.get('/carriers/mapping', requirePermission('services:view'), carriers.mapping);
router.put('/carriers/mapping/:id', requirePermission('services:update'), validate({ body: mappingUpdateBody }), carriers.updateMapping);
router.post('/carriers/mapping/:id/test', requirePermission('services:update'), carriers.test);
router.get('/carriers', requirePermission('vendors:view'), carriers.list);

export default router;

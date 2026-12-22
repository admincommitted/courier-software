import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as audit from './audit.controller';
import { logQuery } from './audit.validation';

/** Audit log (read only, signed-in). */
const router = Router();

router.get('/audit', requirePermission('audit:view'), validate({ query: logQuery }), audit.list);
router.get('/audit/options', requirePermission('audit:view'), audit.options);
router.get('/audit/export.csv', requirePermission('audit:view'), validate({ query: logQuery }), audit.exportCsv);
// permission depends on the entity ("<module>:history" or audit:view): checked in the service
router.get('/audit/:entity/:id', audit.record);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as tally from './tally.controller';
import { exportQuery, tallyPartiesBody, tallySettingsBody } from './tally.validation';

/** /api/tally: Tally Prime settings, party ledgers and voucher XML exports (signed-in staff). */
const router = Router();

router.get('/tally/settings/:companyId', requirePermission('accounts:view'), tally.settings);
router.put('/tally/settings/:companyId', requirePermission('accounts:update'), validate({ body: tallySettingsBody }), tally.saveSettings);
router.get('/tally/parties', requirePermission('accounts:view'), tally.parties);
router.patch('/tally/parties', requirePermission('accounts:update'), validate({ body: tallyPartiesBody }), tally.saveParties);
router.get('/tally/preview', requirePermission('accounts:export'), validate({ query: exportQuery }), tally.preview);
router.post('/tally/exports', requirePermission('accounts:export'), validate({ body: exportQuery }), tally.createExport);
router.get('/tally/exports', requirePermission('accounts:export'), tally.listExports);
router.get('/tally/exports/:id/download', requirePermission('accounts:export'), tally.download);
router.get('/tally/masters/:companyId', requirePermission('accounts:export'), tally.masters);

export default router;

import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as customs from './customs.controller';
import { createBatchBody, customsSettingsBody, entryStatusBody, filedBody, listEntriesQuery, saveEntryBody } from './customs.validation';

/** /api/customs: CSB / CBE entries per AWB, batches, ECCS export (signed-in staff). */
const router = Router();

router.get('/customs/settings/:companyId', requirePermission('customs:view'), customs.settings);
router.put('/customs/settings/:companyId', requirePermission('companies:update'), validate({ body: customsSettingsBody }), customs.saveSettings);

router.get('/customs/entries', requirePermission('customs:view'), validate({ query: listEntriesQuery }), customs.list);
router.post('/customs/entries/:id/status', requirePermission('customs:update'), validate({ body: entryStatusBody }), customs.setStatus);

router.get('/customs/shipments/:awb', requirePermission('customs:view'), customs.get);
router.put('/customs/shipments/:awb', requirePermission('customs:update'), validate({ body: saveEntryBody }), customs.save);
router.get('/customs/shipments/:awb/print', requirePermission('customs:view'), customs.printEntry);

router.get('/customs/batches', requirePermission('customs:view'), customs.batches);
router.post('/customs/batches', requirePermission('customs:create'), validate({ body: createBatchBody }), customs.createBatch);
router.get('/customs/batches/:id', requirePermission('customs:view'), customs.batch);
router.delete('/customs/batches/:id/entries/:entryId', requirePermission('customs:update'), customs.removeEntry);
router.post('/customs/batches/:id/filed', requirePermission('customs:update'), validate({ body: filedBody }), customs.markFiled);
router.get('/customs/batches/:id/eccs.csv', requirePermission('customs:export'), customs.eccsCsv);
router.get('/customs/batches/:id/print', requirePermission('customs:view'), customs.printBatch);

export default router;

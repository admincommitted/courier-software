import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as einvoice from './einvoice.controller';
import { bulkGenerateBody, cancelIrnBody, EInvoiceSettingsSchema, registerQuery } from './einvoice.validation';

/** /api/einvoice: GST e-invoicing (IRN) register, company settings, generate / cancel (signed-in staff). */
const router = Router();

router.get('/einvoice', requirePermission('invoice:view'), validate({ query: registerQuery }), einvoice.register);
// Settings routes come first: '/einvoice/:kind/:id' would otherwise catch GET /einvoice/settings/:companyId.
router.get('/einvoice/settings/:companyId', requirePermission('companies:view'), einvoice.settings);
router.put('/einvoice/settings/:companyId', requirePermission('companies:update'), validate({ body: EInvoiceSettingsSchema }), einvoice.saveSettings);
router.post('/einvoice/bulk-generate', requirePermission('invoice:einvoice'), validate({ body: bulkGenerateBody }), einvoice.bulkGenerate);
router.get('/einvoice/:kind/:id', requirePermission('invoice:view'), einvoice.status);
router.post('/einvoice/:kind/:id/generate', requirePermission('invoice:einvoice'), einvoice.generate);
router.post('/einvoice/:kind/:id/cancel', requirePermission('invoice:einvoice'), validate({ body: cancelIrnBody }), einvoice.cancel);

export default router;

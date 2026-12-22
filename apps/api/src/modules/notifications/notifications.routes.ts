import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as notifications from './notifications.controller';
import { awbPdfBody, dashboardQuery, listNotificationsQuery, notifySettingsBody, templateUpdateBody, testTemplateBody } from './notifications.validation';

/** /api/notifications: alert outbox, templates, dashboard and per-customer alert settings (signed-in staff). */
const router = Router();

// fixed paths before "/notifications/:id"
router.get('/notifications/status', requirePermission('notifications:view'), notifications.status);
router.get('/notifications/dashboard', requirePermission('notifications:view'), validate({ query: dashboardQuery }), notifications.dashboard);
router.get('/notifications/templates', requirePermission('notifications:view'), notifications.templates);
router.patch('/notifications/templates/:id', requirePermission('notifications:update'), validate({ body: templateUpdateBody }), notifications.updateTemplate);
router.post('/notifications/templates/:id/test', requirePermission('notifications:update'), validate({ body: testTemplateBody }), notifications.testTemplate);
router.get('/notifications', requirePermission('notifications:view'), validate({ query: listNotificationsQuery }), notifications.list);
router.post('/notifications/run', requirePermission('notifications:update'), notifications.run);
router.post('/notifications/awb-pdf/:shipmentId', requirePermission('awb:view'), validate({ body: awbPdfBody }), notifications.awbPdf);
router.get('/notifications/customers/:customerId', requirePermission('customers:view'), notifications.customerSettings);
router.put('/notifications/customers/:customerId', requirePermission('customers:update'), validate({ body: notifySettingsBody }), notifications.setCustomerSettings);
router.post('/notifications/:id/retry', requirePermission('notifications:update'), notifications.retry);

export default router;

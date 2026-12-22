import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as builder from './builder/report-builder.controller';
import { runQuery, saveReportBody } from './builder/report-builder.validation';
import * as dashboard from './dashboard/dashboard.controller';
import { dashboardQuery } from './dashboard/dashboard.validation';
import * as fixed from './fixed-reports/fixed-reports.controller';
import { fixedReportQuery } from './fixed-reports/fixed-reports.validation';
import * as reports from './reports.controller';
import { misQuery, pendingQuery, registerQuery, salesQuery } from './reports.validation';

/** /api/reports, /api/dashboard, /api/fixed-reports, /api/report-builder and the portal's /api/portal/reports (signed-in). */
const router = Router();

// ---- standard reports
router.get('/reports/mis', requirePermission('reports:view'), validate({ query: misQuery }), reports.mis);
router.get('/reports/mis.csv', requirePermission('reports:export'), validate({ query: misQuery }), reports.misCsv);
router.get('/reports/awb-register', requirePermission('reports:view'), validate({ query: registerQuery }), reports.register);
router.get('/reports/awb-register.csv', requirePermission('reports:export'), validate({ query: registerQuery }), reports.registerCsv);
router.get('/reports/sales', requirePermission('reports:view'), validate({ query: salesQuery }), reports.sales);
router.get('/reports/sales.csv', requirePermission('reports:export'), validate({ query: salesQuery }), reports.salesCsv);
router.get('/reports/pending', requirePermission('reports:view'), validate({ query: pendingQuery }), reports.pending);
router.get('/reports/pending.csv', requirePermission('reports:export'), validate({ query: pendingQuery }), reports.pendingCsv);
// Outstanding is an accounts figure: it needs accounts rights as well.
router.get('/reports/outstanding', requirePermission('accounts:view'), reports.outstanding);
router.get('/reports/outstanding.csv', requirePermission('accounts:export'), reports.outstandingCsv);

// ---- dashboard
router.get('/dashboard', requirePermission('awb:view'), validate({ query: dashboardQuery }), dashboard.summary);

// ---- fixed reports (ITD report menu)
router.get('/fixed-reports', requirePermission('reports:view'), fixed.list);
router.get('/fixed-reports/:key', requirePermission('reports:view'), validate({ query: fixedReportQuery }), fixed.run);
router.get('/fixed-reports/:key/export.csv', requirePermission('reports:export'), validate({ query: fixedReportQuery }), fixed.exportCsv);

// ---- report builder (saved reports)
router.get('/report-builder/catalog', requirePermission('reports:view'), builder.catalog);
router.get('/report-builder/reports', requirePermission('reports:view'), builder.list);
router.post('/report-builder/reports', requirePermission('reports:create'), validate({ body: saveReportBody }), builder.create);
router.get('/report-builder/reports/:id', requirePermission('reports:view'), builder.get);
router.patch('/report-builder/reports/:id', requirePermission('reports:update'), validate({ body: saveReportBody }), builder.update);
router.delete('/report-builder/reports/:id', requirePermission('reports:delete'), builder.remove);
router.get('/report-builder/reports/:id/run', requirePermission('reports:view'), validate({ query: runQuery }), builder.run);
router.get('/report-builder/reports/:id/run.csv', requirePermission('reports:export'), validate({ query: runQuery }), builder.runCsv);

// ---- customer portal: saved reports open on the portal
router.get('/portal/reports', requirePermission('portal:use'), requirePortalUser, builder.portalList);
router.get('/portal/reports/:id/run', requirePermission('portal:use'), requirePortalUser, validate({ query: runQuery }), builder.portalRun);
router.get('/portal/reports/:id/run.csv', requirePermission('portal:use'), requirePortalUser, validate({ query: runQuery }), builder.portalRunCsv);

export default router;

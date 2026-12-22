import { Router } from 'express';
import accountsRoutes from './modules/accounts/accounts.routes';
import auditRoutes from './modules/audit/audit.routes';
import authRoutes, { authPublicRoutes } from './modules/auth/auth.routes';
import billingRoutes from './modules/billing/billing.routes';
import carriersRoutes from './modules/carriers/carriers.routes';
import crmRoutes from './modules/crm/crm.routes';
import customsRoutes from './modules/customs/customs.routes';
import { docsPublicRoutes } from './modules/docs/docs.routes';
import drsRoutes from './modules/drs/drs.routes';
import einvoiceRoutes from './modules/einvoice/einvoice.routes';
import fieldRoutes from './modules/field/field.routes';
import invoicesRoutes from './modules/invoices/invoices.routes';
import manifestsRoutes from './modules/manifests/manifests.routes';
import mastersRoutes from './modules/masters/masters.routes';
import notificationsRoutes from './modules/notifications/notifications.routes';
import operationsRoutes from './modules/operations/operations.routes';
import pickupsRoutes from './modules/pickups/pickups.routes';
import portalRoutes from './modules/portal/portal.routes';
import ratesRoutes from './modules/rates/rates.routes';
import reportsRoutes from './modules/reports/reports.routes';
import shipmentsRoutes from './modules/shipments/shipments.routes';
import tallyRoutes from './modules/tally/tally.routes';
import trackingRoutes, { trackingPublicRoutes } from './modules/tracking/tracking.routes';
import transfersRoutes from './modules/transfers/transfers.routes';
import usersRoutes from './modules/users/users.routes';
import walletRoutes, { walletPublicRoutes } from './modules/wallet/wallet.routes';

/**
 * Every module's routes, mounted under /api by app.ts.
 * Each module router declares its own full paths (e.g. '/users/:id') with requirePermission + validate per route.
 * Add a new module here: public routers (no login) to PUBLIC_ROUTES, the rest to PROTECTED_ROUTES.
 * Order matters only where paths overlap: drs (GET /shipments/:id/pod) and manifests (/shipments/:awb/parts|split) are mounted before shipments.
 */
const PUBLIC_ROUTES: Router[] = [authPublicRoutes, trackingPublicRoutes, docsPublicRoutes, walletPublicRoutes];

const PROTECTED_ROUTES: Router[] = [
  authRoutes,
  usersRoutes,
  mastersRoutes,
  ratesRoutes,
  drsRoutes,
  manifestsRoutes,
  pickupsRoutes,
  shipmentsRoutes,
  trackingRoutes,
  carriersRoutes,
  transfersRoutes,
  invoicesRoutes,
  accountsRoutes,
  walletRoutes,
  einvoiceRoutes,
  billingRoutes,
  tallyRoutes,
  customsRoutes,
  operationsRoutes,
  reportsRoutes,
  crmRoutes,
  portalRoutes,
  auditRoutes,
  notificationsRoutes,
  fieldRoutes,
];

export function createPublicRouter() {
  const router = Router();
  for (const moduleRouter of PUBLIC_ROUTES) router.use(moduleRouter);
  return router;
}

export function createProtectedRouter() {
  const router = Router();
  for (const moduleRouter of PROTECTED_ROUTES) router.use(moduleRouter);
  return router;
}

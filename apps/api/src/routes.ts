import { Router } from 'express';
import authRoutes, { authPublicRoutes } from './modules/auth/auth.routes';
import usersRoutes from './modules/users/users.routes';

/**
 * Every module's routes, mounted under /api by app.ts.
 * Each module router declares its own full paths (e.g. '/users/:id') with requirePermission + validate per route.
 * Add a new module here: public routers (no login) to PUBLIC_ROUTES, the rest to PROTECTED_ROUTES.
 */
const PUBLIC_ROUTES: Router[] = [authPublicRoutes];

const PROTECTED_ROUTES: Router[] = [authRoutes, usersRoutes];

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

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../core/http';
import { prisma } from '../lib/prisma';
import type { AuthUser } from '../modules/auth/auth.types';
import { effectivePermissions, hasPermission } from '../modules/auth/permissions';
import { verifyToken } from '../utils/jwt';

const userInclude = { role: { select: { name: true, permissions: true } }, hubs: { select: { hubId: true } } } as const;

/**
 * Every protected route: needs a valid bearer token. The user and role are read again on each request,
 * so a disabled user or a changed role takes effect at once. Sets req.user.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) throw new UnauthorizedError('Login required');

  let userId: string;
  try {
    userId = verifyToken(token).sub;
  } catch {
    throw new UnauthorizedError('Session expired, please login again');
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user || !user.active) throw new UnauthorizedError('User is disabled');
  if (user.validTill && user.validTill < new Date()) throw new UnauthorizedError('Login validity expired');
  if (user.onLeave) throw new UnauthorizedError('User is marked on leave');

  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role.name,
    permissions: effectivePermissions(user.role.permissions, user.extraPermissions, user.deniedPermissions),
    hubIds: user.hubs.map((h) => h.hubId),
    customerId: user.customerId,
    serviceModes: Array.isArray(user.awbServiceTypes) ? user.awbServiceTypes : [],
  };
  next();
}

/** The signed-in user in a handler behind authenticate. */
export function authUser(req: Request): AuthUser {
  if (!req.user) throw new UnauthorizedError('Login required');
  return req.user;
}

/** Route needs this permission key (see modules/auth/permissions.ts), e.g. requirePermission('awb:create'). */
export const requirePermission =
  (permission: string): RequestHandler =>
  (req, _res, next) => {
    const user = authUser(req);
    if (!hasPermission(user.permissions, permission)) throw new ForbiddenError(`Missing permission: ${permission}`);
    next();
  };

/**
 * Customer portal routes: a login tied to one customer (User.customerId) only.
 * Staff routes stay closed to these users because the Customer role has no other permission.
 */
export const requirePortalUser: RequestHandler = (req, _res, next) => {
  if (!authUser(req).customerId) throw new ForbiddenError('Customer portal login required');
  next();
};

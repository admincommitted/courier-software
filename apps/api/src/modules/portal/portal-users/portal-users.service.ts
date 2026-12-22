import bcrypt from 'bcryptjs';
import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit, auditChange } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import type { PortalUserBody, UpdatePortalUserBody } from './portal-users.validation';

const BCRYPT_ROUNDS = 10;
const portalUserSelect = { id: true, name: true, email: true, phone: true, active: true, lastLoginAt: true, createdAt: true } as const;

/** Staff side: a customer's portal logins (users tied to the customer, role "Customer"). */
export class PortalUsersService {
  list(customerId: string) {
    return prisma.user.findMany({ where: { customerId }, orderBy: { createdAt: 'asc' }, select: portalUserSelect });
  }

  async create(customerId: string, b: PortalUserBody, u: AuthUser) {
    const [customer, role] = await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } }),
      prisma.role.findUnique({ where: { name: 'Customer' }, select: { id: true } }),
    ]);
    if (!customer) throw new NotFoundError('Customer not found');
    if (!role) throw new BadRequestError('Customer role missing: run the seed with --sync-roles');
    const user = await prisma.user.create({
      data: { name: b.name, email: b.email, phone: b.phone, passwordHash: await bcrypt.hash(b.password, BCRYPT_ROUNDS), roleId: role.id, customerId },
      select: portalUserSelect,
    });
    await audit(prisma, u.id, 'user', user.id, 'create_portal_user', { customerId });
    return user;
  }

  async update(customerId: string, userId: string, b: UpdatePortalUserBody, u: AuthUser) {
    const target = await prisma.user.findFirst({ where: { id: userId, customerId }, select: { active: true } });
    if (!target) throw new NotFoundError('Portal user not found');
    const user = await prisma.user.update({
      where: { id: userId },
      data: { active: b.active, passwordHash: b.password ? await bcrypt.hash(b.password, BCRYPT_ROUNDS) : undefined },
      select: portalUserSelect,
    });
    await auditChange(prisma, u.id, 'user', userId, { active: target.active }, b.active === undefined ? {} : { active: b.active }, 'update_portal_user', b.password ? { passwordReset: true } : undefined);
    return user;
  }
}

export const portalUsersService = new PortalUsersService();

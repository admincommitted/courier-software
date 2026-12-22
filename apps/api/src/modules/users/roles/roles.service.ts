import { BadRequestError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import type { RoleBody, UpdateRoleBody } from './roles.validation';

export class RolesService {
  list() {
    return prisma.role.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { users: true } } } });
  }

  create(b: RoleBody) {
    return prisma.role.create({ data: { ...b, permissions: toJson(b.permissions) } });
  }

  async update(id: string, b: UpdateRoleBody, by: AuthUser) {
    const role = await prisma.role.findUniqueOrThrow({ where: { id } });
    if (role.name === 'Superadmin' && b.permissions && !b.permissions.includes('*')) throw new BadRequestError('Superadmin must keep all permissions');
    const updated = await prisma.role.update({ where: { id }, data: { ...b, permissions: toJson(b.permissions) } });
    await audit(prisma, by.id, 'role', id, 'update', b);
    return updated;
  }
}

export const rolesService = new RolesService();

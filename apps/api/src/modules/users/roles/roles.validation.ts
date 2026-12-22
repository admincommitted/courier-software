import { z } from 'zod';
import { patchOf } from '../../../utils/zod';
import { allPermissionKeys } from '../../auth/permissions';

const valid = new Set(allPermissionKeys());

export const roleBody = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  permissions: z.array(z.string()).refine((ps) => ps.every((p) => p === '*' || valid.has(p) || /^[a-z.]+:\*$/.test(p)), 'Unknown permission key'),
});
export type RoleBody = z.infer<typeof roleBody>;

export const updateRoleBody = patchOf(roleBody);
export type UpdateRoleBody = z.infer<typeof updateRoleBody>;

import { z } from 'zod';
import { fmt } from '../../utils/validators';
import { patchOf } from '../../utils/zod';
import { allPermissionKeys } from '../auth/permissions';

const password = z.string().min(10, 'Password must be at least 10 characters');
const permList = z.array(z.string()).max(500).refine((ps) => ps.every((p) => allPermissionKeys().includes(p)), 'Unknown permission key');
const dateOnly = z.coerce.date().optional().nullable();

export const createUserBody = z.object({
  email: z.string().email().transform((s) => s.toLowerCase()),
  name: z.string().trim().min(1),
  phone: fmt('phone'),
  password,
  roleId: z.string(),
  hubIds: z.array(z.string()).default([]),
  validTill: z.coerce.date().optional().nullable(),
  customerId: z.string().optional().nullable(),
  active: z.boolean().default(true),
  companyId: z.string().optional().nullable(),
  birthDate: dateOnly,
  joiningDate: dateOnly,
  kycType: z.enum(['AADHAAR', 'PAN', 'PASSPORT', 'DL', 'VOTER']).optional().nullable(),
  kycNo: z.string().trim().max(30).optional().nullable(),
  onLeave: z.boolean().optional(),
  awbServiceTypes: z.array(z.enum(['AIR', 'SURFACE', 'OCEAN'])).optional(),
  extraPermissions: permList.optional(),
  deniedPermissions: permList.optional(),
});
export type CreateUserBody = z.infer<typeof createUserBody>;

export const updateUserBody = patchOf(createUserBody.omit({ password: true })).extend({ password: password.optional() });
export type UpdateUserBody = z.infer<typeof updateUserBody>;

export const listUsersQuery = z.object({
  q: z.string().trim().max(80).optional(),
  roleId: z.string().optional(),
  hubId: z.string().optional(),
  status: z.enum(['active', 'inactive', 'leave']).optional(),
  staff: z.enum(['staff', 'portal']).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const userFileParams = z.object({ id: z.string().min(1), kind: z.enum(['kyc', 'photo'], { message: 'kind must be kyc or photo' }) });
export type UserFileParams = z.infer<typeof userFileParams>;

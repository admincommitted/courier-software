import { z } from 'zod';
import { fmtU } from '../../../utils/validators';

export const portalUserBody = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  phone: fmtU('phone'),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});
export type PortalUserBody = z.infer<typeof portalUserBody>;

export const updatePortalUserBody = z.object({ active: z.boolean().optional(), password: z.string().min(10).optional() });
export type UpdatePortalUserBody = z.infer<typeof updatePortalUserBody>;

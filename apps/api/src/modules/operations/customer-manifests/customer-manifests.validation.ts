import { z } from 'zod';

const awbList = z.array(z.string().trim().min(1).max(40)).min(1).max(500);

export const createCustomerManifestBody = z.object({
  customerId: z.string(),
  hubId: z.string().optional().nullable(),
  awbNos: awbList,
  bags: z.coerce.number().int().min(0).max(9999).default(0),
  vehicleNo: z.string().trim().max(20).optional().nullable(),
  remarks: z.string().trim().max(300).optional().nullable(),
});
export type CreateCustomerManifestBody = z.infer<typeof createCustomerManifestBody>;

export const portalCreateCustomerManifestBody = createCustomerManifestBody.omit({ customerId: true, hubId: true });
export type PortalCreateCustomerManifestBody = z.infer<typeof portalCreateCustomerManifestBody>;

export const listCustomerManifestsQuery = z.object({
  manifestNo: z.string().trim().optional(),
  customerId: z.string().optional(),
  hubId: z.string().optional(),
  awbNo: z.string().trim().optional(),
  status: z.enum(['SUBMITTED', 'PARTIAL', 'RECEIVED', 'CANCELLED']).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type ListCustomerManifestsQuery = z.infer<typeof listCustomerManifestsQuery>;

export const receiveBody = z.object({ awbNo: z.string().trim().min(1), weight: z.coerce.number().positive().optional() });
export type ReceiveBody = z.infer<typeof receiveBody>;

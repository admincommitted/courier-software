import { z } from 'zod';

export const drsBody = z.object({ hubId: z.string(), deliveryBoyId: z.string(), date: z.coerce.date(), vehicleNo: z.string().trim().max(20).optional() });
export type DrsBody = z.infer<typeof drsBody>;

export const listDrsQuery = z.object({ status: z.enum(['OPEN', 'OUT', 'CLOSED']).optional(), hubId: z.string().optional() });
export type ListDrsQuery = z.infer<typeof listDrsQuery>;

export const awbNoBody = z.object({ awbNo: z.string().trim().min(1) });
export type AwbNoBody = z.infer<typeof awbNoBody>;

export const deliveryResultBody = z.discriminatedUnion('result', [
  z.object({ result: z.literal('DELIVERED'), receiverName: z.string().trim().min(2).max(120), relation: z.string().trim().max(40).optional(), otp: z.string().trim().max(10).optional(), codCollected: z.boolean().optional() }),
  z.object({ result: z.literal('UNDELIVERED'), reason: z.string().trim().min(3).max(200) }),
]);
export type DeliveryResultBody = z.infer<typeof deliveryResultBody>;

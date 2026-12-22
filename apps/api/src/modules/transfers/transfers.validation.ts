import { z } from 'zod';

export const createTransferBody = z
  .object({ fromHubId: z.string(), toHubId: z.string(), vehicleNo: z.string().trim().max(20).optional(), driverName: z.string().trim().max(60).optional(), remarks: z.string().trim().max(300).optional() })
  .refine((t) => t.fromHubId !== t.toHubId, { message: 'From and to hub must differ', path: ['toHubId'] });
export type CreateTransferBody = z.infer<typeof createTransferBody>;

/** A scanned AWB (AWB, forwarding or reference no.). */
export const awbBody = z.object({ awbNo: z.string().trim().min(1) });
export type AwbBody = z.infer<typeof awbBody>;

export const listTransfersQuery = z.object({
  status: z.enum(['OPEN', 'DISPATCHED', 'RECEIVED']).optional(),
  incoming: z.enum(['true', 'false']).optional(),
  fromHubId: z.string().optional(),
  toHubId: z.string().optional(),
  q: z.string().trim().max(40).optional(), // transfer no. / vehicle / driver
  awbNo: z.string().trim().max(40).optional(), // AWB, forwarding or reference no.
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ListTransfersQuery = z.infer<typeof listTransfersQuery>;

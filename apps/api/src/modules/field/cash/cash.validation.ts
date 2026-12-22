import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const cashEntryBody = z.object({
  clientRef: z.string().min(8).max(64),
  kind: z.enum(['TOPAY', 'PICKUP', 'OTHER']),
  mode: z.enum(['CASH', 'UPI']).default('CASH'),
  amount: z.coerce.number().positive().max(10_000_000),
  awbNo: z.string().max(40).optional(),
  pickupId: z.string().optional(),
  drsItemId: z.string().optional(),
  note: z.string().max(300).optional(),
});
export type CashEntryBody = z.infer<typeof cashEntryBody>;

export const handoverBody = z.object({ remarks: z.string().max(300).optional() });
export type HandoverBody = z.infer<typeof handoverBody>;

export const receiveBody = z.object({ receivedAmt: z.coerce.number().min(0).max(10_000_000), remarks: z.string().max(300).optional() });
export type ReceiveBody = z.infer<typeof receiveBody>;

export const dayQuery = z.object({ date: day.optional() });
export type DayQuery = z.infer<typeof dayQuery>;

export const cashReportQuery = z.object({ date: day.optional(), to: day.optional(), userId: z.string().optional() });
export type CashReportQuery = z.infer<typeof cashReportQuery>;

import { z } from 'zod';

/** Route-level bodies and queries of /shipments. The booking schemas themselves are in shipments.schemas.ts. */

export const importBody = z.object({ csv: z.string().min(1).max(5_000_000), dryRun: z.boolean().default(false) });
export type ImportBody = z.infer<typeof importBody>;

export const bookingLayoutBody = z.object({ hidden: z.array(z.string().max(60)).max(50) });
export type BookingLayoutBody = z.infer<typeof bookingLayoutBody>;

/** AWB nos. or ids, comma / space separated. */
export const awbLabelsQuery = z.object({ ids: z.string().min(1).max(20_000) });
export type AwbLabelsQuery = z.infer<typeof awbLabelsQuery>;

export const inScanBody = z.object({ awbNo: z.string().min(1), weight: z.coerce.number().positive().optional() });
export type InScanBody = z.infer<typeof inScanBody>;

export const forwardingNoBody = z.object({ forwardingNo: z.string().trim().min(3).max(40) });
export type ForwardingNoBody = z.infer<typeof forwardingNoBody>;

/** Hold and cancel need a reason. */
export const reasonBody = z.object({ reason: z.string().trim().min(3).max(200) });
export type ReasonBody = z.infer<typeof reasonBody>;

export const unholdBody = z.object({ reason: z.string().trim().max(200).optional() });
export type UnholdBody = z.infer<typeof unholdBody>;

import { z } from 'zod';
import { fmtRequired } from '../../utils/validators';
import { patchOf } from '../../utils/zod';

export const pickupBody = z.object({
  customerId: z.string(),
  hubId: z.string(),
  contactName: z.string().trim().min(1).max(120),
  phone: fmtRequired('phone'),
  address: z.object({
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(80),
    state: z.string().trim().max(80).optional(),
    pincode: z.string().trim().max(20).optional(),
  }),
  pickupDate: z.coerce.date(),
  timeSlot: z.string().trim().max(40).optional(),
  pieces: z.coerce.number().int().positive().default(1),
  weight: z.coerce.number().min(0).optional(),
  remarks: z.string().trim().max(300).optional(),
  priority: z.boolean().default(false),
  tokenNo: z.string().trim().max(40).optional(),
  commitId: z.string().trim().max(40).optional(),
  poNumber: z.string().trim().max(40).optional(),
  estimateNo: z.string().trim().max(40).optional(),
  serviceCode: z.string().trim().max(40).optional(),
  boxes: z
    .array(z.object({ length: z.coerce.number().min(0), breadth: z.coerce.number().min(0), height: z.coerce.number().min(0), weight: z.coerce.number().min(0), count: z.coerce.number().int().min(1).max(999).default(1) }))
    .max(200)
    .optional(),
});
export type PickupBody = z.infer<typeof pickupBody>;

export const pickupUpdateBody = patchOf(pickupBody.omit({ customerId: true }));
export type PickupUpdateBody = z.infer<typeof pickupUpdateBody>;

export const listPickupsQuery = z.object({
  status: z.enum(['PENDING', 'ASSIGNED', 'PICKED', 'FAILED', 'CANCELLED']).optional(),
  hubId: z.string().optional(),
  customerId: z.string().optional(),
  date: z.coerce.date().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().trim().max(40).optional(), // pickup no., token, PO, contact
  priority: z.enum(['true', 'false']).optional(),
});
export type ListPickupsQuery = z.infer<typeof listPickupsQuery>;

export const pickupSheetBody = z.object({
  hubId: z.string(), assignedToId: z.string(), date: z.coerce.date(), pickupIds: z.array(z.string()).min(1),
  routeName: z.string().trim().max(60).optional(), vehicleNo: z.string().trim().max(20).optional(), controllerId: z.string().optional(), remarks: z.string().trim().max(300).optional(),
  routeCode: z.string().trim().max(30).optional(), vehicleDetail: z.string().trim().max(100).optional(), driverName: z.string().trim().max(80).optional(),
});
export type PickupSheetBody = z.infer<typeof pickupSheetBody>;

/** ITD pickup sheet row: dockets, amount collected, AWBs / PCS received, volume weight. */
export const sheetRowBody = z.object({
  dockets: z.coerce.number().int().min(0).max(100_000).nullable().optional(),
  amount: z.coerce.number().min(0).max(100_000_000).nullable().optional(),
  awbsReceived: z.coerce.number().int().min(0).max(100_000).nullable().optional(),
  pcsReceived: z.coerce.number().int().min(0).max(1_000_000).nullable().optional(),
  volWeight: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
  remarks: z.string().trim().max(300).optional(),
});
export type SheetRowBody = z.infer<typeof sheetRowBody>;

export const pickupResultBody = z.discriminatedUnion('status', [
  z.object({ status: z.literal('PICKED'), awbNos: z.array(z.string().trim().min(1)).default([]), pieces: z.coerce.number().int().positive().optional(), weight: z.coerce.number().min(0).optional() }),
  z.object({ status: z.literal('FAILED'), reason: z.string().trim().min(3).max(300) }),
]);
export type PickupResultBody = z.infer<typeof pickupResultBody>;

export const cancelPickupBody = z.object({ reason: z.string().trim().min(3) });
export type CancelPickupBody = z.infer<typeof cancelPickupBody>;

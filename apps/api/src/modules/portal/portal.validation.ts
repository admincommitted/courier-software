import { z } from 'zod';
import { fmtRequired } from '../../utils/validators';
import { PortalBookingSchema } from '../shipments/shipments.schemas';

export const portalShipmentListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().optional(),
  status: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type PortalShipmentListQuery = z.infer<typeof portalShipmentListQuery>;

export const quoteBody = z.object({
  serviceId: z.string().optional(),
  destCountry: z.string().trim().length(2).toUpperCase(),
  docType: z.enum(['DOX', 'NDOX']).default('NDOX'),
  actualWeight: z.coerce.number().min(0).optional(),
  boxes: z
    .array(z.object({ length: z.coerce.number().positive(), breadth: z.coerce.number().positive(), height: z.coerce.number().positive(), weight: z.coerce.number().min(0) }))
    .default([]),
});
export type QuoteBody = z.infer<typeof quoteBody>;

/** Customers book on credit for themselves; hub, carrier push and AWB number are decided by staff. */
export const bookBody = PortalBookingSchema;
export type BookBody = z.infer<typeof bookBody>;

export const pickupBody = z.object({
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
});
export type PickupBody = z.infer<typeof pickupBody>;

export const ticketBody = z.object({
  awbNo: z.string().trim().toUpperCase().optional(),
  category: z.enum(['DELAY', 'DAMAGE', 'LOST', 'SHORT_DELIVERY', 'WRONG_DELIVERY', 'PICKUP', 'BILLING', 'CUSTOMS', 'OTHER']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().max(4000).optional(),
  contactName: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(30).optional(),
});
export type TicketBody = z.infer<typeof ticketBody>;

export const ticketCommentBody = z.object({ body: z.string().trim().min(1).max(4000) });
export type TicketCommentBody = z.infer<typeof ticketCommentBody>;

export const ledgerQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
export type LedgerQuery = z.infer<typeof ledgerQuery>;

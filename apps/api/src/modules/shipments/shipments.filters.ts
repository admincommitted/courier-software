import type { Prisma } from '../../lib/prisma';
import { istEnd, istStart } from '../../utils/dates';
import { jsonKeyContains, jsonNameContains } from '../../utils/db';
import type { AuthUser } from '../auth/auth.types';
import { BAGGED } from '../manifests/split-awb';
import type { ListShipmentsSchema } from './shipments.schemas';
import type { z } from 'zod';

export type ListShipmentsQuery = z.infer<typeof ListShipmentsSchema>;

/** Sort choices of the AWB list. */
export const SORTS = {
  booking_desc: { bookingDate: 'desc' },
  booking_asc: { bookingDate: 'asc' },
  awb_asc: { awbNo: 'asc' },
  awb_desc: { awbNo: 'desc' },
} as const;

/** Users tied to hubs only see their hubs' shipments. */
export function hubScope(user: AuthUser): Prisma.ShipmentWhereInput {
  if (user.permissions.includes('*') || user.hubIds.length === 0) return {};
  return { OR: [{ hubId: { in: user.hubIds } }, { hubId: null }] };
}

/** The AWB list / export filter: hub and customer scope, the main filters and the ITD extras. */
export function shipmentListWhere(q: ListShipmentsQuery, user: AuthUser): Prisma.ShipmentWhereInput {
  const and: Prisma.ShipmentWhereInput[] = [hubScope(user)];
  if (user.customerId) and.push({ customerId: user.customerId });
  if (q.q) {
    const term = q.q;
    and.push({
      OR: [
        { awbNo: { contains: term } },
        { forwardingNo: { contains: term } },
        { referenceNo: { contains: term } },
        ...(jsonNameContains('consignee', term) as Prisma.ShipmentWhereInput[]),
      ],
    });
  }
  if (q.customerId) and.push({ customerId: q.customerId });
  if (q.serviceId) and.push({ serviceId: q.serviceId });
  if (q.hubId) and.push({ hubId: q.hubId });
  if (q.status) and.push({ status: { in: q.status.split(',') } });
  if (q.destCountry) and.push({ destCountry: q.destCountry.toUpperCase() });
  if (q.from) and.push({ bookingDate: { gte: istStart(q.from) } });
  if (q.to) and.push({ bookingDate: { lte: istEnd(q.to) } });
  if (q.invoiced) and.push(q.invoiced === 'true' ? { invoiceId: { not: null } } : { invoiceId: null });
  if (q.manifested) and.push(q.manifested === 'true' ? BAGGED : { NOT: BAGGED });
  if (q.onHold) and.push({ onHold: q.onHold === 'true' });
  for (const x of listFilters(q)) and.push(x);
  return { AND: and };
}

/** The extra ITD "All AWB Entry" filters, each an AND condition. */
export function listFilters(q: ListShipmentsQuery): Prisma.ShipmentWhereInput[] {
  const out: Prisma.ShipmentWhereInput[] = [];
  const has = (t?: string) => ({ contains: t! });
  const range = (from?: Date, to?: Date) => ({ gte: from ? istStart(from) : undefined, lte: to ? istEnd(to) : undefined });
  if (q.awbFrom || q.awbTo) out.push({ awbNo: { gte: q.awbFrom?.toUpperCase(), lte: q.awbTo?.toUpperCase() } });
  if (q.parentCustomerId) out.push({ customer: { OR: [{ id: q.parentCustomerId }, { parentCustomerId: q.parentCustomerId }] } });
  if (q.vendorId) out.push({ OR: [{ costVendorId: q.vendorId }, { costVendorId: null, service: { vendorId: q.vendorId } }] });
  if (q.productCode) out.push({ productCode: q.productCode });
  if (q.mode) out.push({ service: { mode: q.mode } });
  if (q.docType) out.push({ docType: q.docType });
  if (q.paymentMode) out.push({ paymentMode: q.paymentMode });
  if (q.companyId) out.push({ companyId: q.companyId });
  if (q.salesmanId) out.push({ salesmanId: q.salesmanId });
  if (q.createdById) out.push({ createdById: q.createdById });
  if (q.forwardingNo) out.push({ OR: [{ forwardingNo: has(q.forwardingNo) }, { forwardingNo2: has(q.forwardingNo) }, { forwardingNo3: has(q.forwardingNo) }] });
  if (q.referenceNo) out.push({ referenceNo: has(q.referenceNo) });
  if (q.mawbNo) out.push({ mawbNo: has(q.mawbNo) });
  if (q.destCity) out.push({ destCity: has(q.destCity) });
  if (q.destPincode) out.push({ destPincode: q.destPincode });
  if (q.contents) out.push({ contents: has(q.contents) });
  if (q.shipperName) out.push(jsonKeyContains('shipper', 'name', q.shipperName) as Prisma.ShipmentWhereInput);
  if (q.shipperCity) out.push(jsonKeyContains('shipper', 'city', q.shipperCity) as Prisma.ShipmentWhereInput);
  if (q.shipperPhone) out.push(jsonKeyContains('shipper', 'phone', q.shipperPhone) as Prisma.ShipmentWhereInput);
  if (q.consigneeName) out.push(jsonKeyContains('consignee', 'name', q.consigneeName) as Prisma.ShipmentWhereInput);
  if (q.consigneePhone) out.push(jsonKeyContains('consignee', 'phone', q.consigneePhone) as Prisma.ShipmentWhereInput);
  if (q.inscanFrom || q.inscanTo) out.push({ inScannedAt: range(q.inscanFrom, q.inscanTo) });
  if (q.invoiceFrom || q.invoiceTo) out.push({ invoice: { invoiceDate: range(q.invoiceFrom, q.invoiceTo) } });
  if (q.createdFrom || q.createdTo) out.push({ createdAt: range(q.createdFrom, q.createdTo) });
  if (q.inscanned) out.push({ inScannedAt: q.inscanned === 'true' ? { not: null } : null });
  if (q.delivered) out.push(q.delivered === 'true' ? { status: 'DELIVERED' } : { status: { not: 'DELIVERED' } });
  if (q.oda) out.push({ isOda: q.oda === 'true' });
  return out;
}

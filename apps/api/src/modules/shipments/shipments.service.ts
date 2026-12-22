import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../core/http';
import { childLogger } from '../../core/logger';
import { prisma, toJson, type DbTx, type Prisma } from '../../lib/prisma';
import { audit, auditChange, diff } from '../../utils/audit';
import { csvObjects } from '../../utils/csv';
import { D, money } from '../../utils/money';
import { yymmdd } from '../../utils/scope';
import { nextNumber } from '../../utils/sequence';
import { customerExposure, invoiceOutstanding } from '../accounts/accounts.service';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { billingSettings } from '../billing/billing';
import { carriersService } from '../carriers/carriers.service';
import { Address, CarrierShipment } from '../carriers/types';
import { checkBookingRules, customerSection, switchOn } from '../masters/party-settings';
import { RuleContext, rulesService } from '../masters/rules';
import { RateError } from '../rates/rate-engine';
import { ratesService, type WeightOverride } from '../rates/rates.service';
import { applySalesBilling, salesBaseFromQuote, SalesOverride } from '../rates/sales-billing';
import { settleShipment } from '../wallet/ledger';
import { bookingFieldCatalog, bookingSections } from './booking-fields';
import { csbFor, exportProblems, itemsTotal, valueNeedsConfirm } from './export-rules';
import { IMPORT_COLUMNS, IMPORT_SAMPLE, rowToBooking } from './import';
import { BookingExtra, Material, moveStock, priceMaterials } from './materials';
import { hubScope, shipmentListWhere, SORTS, type ListShipmentsQuery } from './shipments.filters';
import { CreateShipmentInput, CreateShipmentSchema, UpdateShipmentInput } from './shipments.schemas';
import type { BookingLayoutBody, ImportBody } from './shipments.validation';
import { EWAY_LIMIT, pickupSlot } from './validation';

const log = childLogger('shipments');

type PriceInput = {
  customerId: string; serviceId: string; destCountry: string; docType: string; actualWeight?: number; boxes: any[]; at: Date;
  consignerWeight?: number | null; addWeight?: number | null; weightOverride?: WeightOverride | null;
  rule?: Partial<RuleContext>;
};
/** Pieces = boxes incl. the box count of each row. */
export const piecesOf = (boxes: { count?: number }[]) => Math.max(boxes.reduce((n, b) => n + Math.max(1, b.count ?? 1), 0), 1);
const DEFAULT_AWB_PREFIX = process.env.AWB_PREFIX ?? 'CC';
const gstRate = () => Number(process.env.GST_RATE ?? 18);

/** Most AWBs printed in one bulk label print. */
const MAX_LABELS = 500;
/** Most rows of the AWB list CSV export. */
const MAX_EXPORT_ROWS = 20_000;
/** Most rows of one CSV import. */
const MAX_IMPORT_ROWS = 1000;
/** Booking form layout record (Master > app-setting BOOKING_FORM). */
const BOOKING_FORM_KEY = { type: 'app-setting', code: 'BOOKING_FORM' };

/**
 * Contract price + the user's manual sales billing -> the money fields of a Shipment.
 * rateBreakup comes back as JSON text, ready to save.
 */
export function salesData(rateBreakup: any, fallback: { chargeableWeight: unknown; freight: unknown; fuelSurcharge: unknown }, override: SalesOverride | null | undefined) {
  const sale = rateBreakup?.sale;
  const base = sale
    ? salesBaseFromQuote(sale)
    : { chargeableWeight: D(fallback.chargeableWeight as any), freight: D(fallback.freight as any), fscPercent: D(fallback.freight as any).gt(0) ? D(fallback.fuelSurcharge as any).div(D(fallback.freight as any)).mul(100) : 0, charges: [] };
  let r;
  try {
    r = applySalesBilling(base, override, gstRate());
  } catch (e) {
    if (e instanceof RateError) throw new BadRequestError(e.message);
    throw e;
  }
  return {
    freight: r.freight,
    fuelSurcharge: r.fuelSurcharge,
    otherCharges: r.otherCharges,
    discount: r.discount,
    nonTaxableAmount: r.nonTaxableAmount,
    taxableAmount: r.taxableAmount,
    rateBreakup: toJson({ ...(rateBreakup ?? {}), billing: r }),
  };
}

/** Fields hidden from users without awb.vendor:view. */
const VENDOR_FIELDS = ['purchaseAmount', 'forwardingNo', 'carrierStatus', 'carrierLogs', 'vendorWeight', 'vendorCharges', 'vendorCost', 'vendorCostSource', 'vendorCostAt'] as const;

/** Route and AWB choices the rule masters (rate modifier, TAT, mappings) can match on. */
function routeRule(shipper: { country?: string; city?: string; state?: string; pincode?: string } | undefined, consignee: { city?: string; state?: string } | undefined, x: { paymentMode?: string | null; insuranceBy?: string | null; dispatchType?: string | null; incoterm?: string | null; csbForm?: string | null; destHubId?: string | null }) {
  return {
    originCountry: shipper?.country ?? 'IN', originCity: shipper?.city ?? null, originState: shipper?.state ?? null, originPincode: shipper?.pincode ?? null,
    destCity: consignee?.city ?? null, destState: consignee?.state ?? null,
    paymentMode: x.paymentMode ?? null, insuranceBy: x.insuranceBy ?? null, dispatchType: x.dispatchType ?? null, incoterm: x.incoterm ?? null, csbForm: x.csbForm ?? null, destHubId: x.destHubId ?? null,
  };
}

type CsbCustomer = { iec: string | null; adCode: string | null; lutNo: string | null; lutValidTill: Date | null; gstin: string | null };
/** ITD booking "CSB V" block: IEC / GSTIN / LUT / AD code typed on the AWB take the place of the customer's. */
export function withCsbv<T extends CsbCustomer>(c: T, v?: BookingExtra['csbv'] | null): T {
  if (!v) return c;
  return {
    ...c,
    iec: v.iec ?? c.iec,
    gstin: v.gstin ?? c.gstin,
    adCode: v.bankAdCode ?? c.adCode,
    ...(v.lutNo ? { lutNo: v.lutNo, lutValidTill: v.lutTill ? new Date(`${v.lutTill}T00:00:00Z`) : null } : {}),
  };
}

export class ShipmentsService {
  nextAwbNo(tx: DbTx, prefix = DEFAULT_AWB_PREFIX): Promise<string> {
    return nextNumber(tx, prefix, 8);
  }

  redact<T extends Record<string, any>>(shipment: T, user: AuthUser): T {
    if (hasPermission(user.permissions, 'awb.vendor:view')) return shipment;
    const copy: Record<string, any> = { ...shipment };
    for (const f of VENDOR_FIELDS) delete copy[f];
    if (copy.rateBreakup) copy.rateBreakup = { ...copy.rateBreakup, purchase: undefined };
    return copy as T;
  }

  /** Users tied to hubs only see their hubs' shipments. */
  hubScope(user: AuthUser): Prisma.ShipmentWhereInput {
    return hubScope(user);
  }

  /** All AWB Entry list: one page with the total. */
  async list(q: ListShipmentsQuery, user: AuthUser) {
    const where = shipmentListWhere(q, user);
    const [total, items] = await Promise.all([
      prisma.shipment.count({ where }),
      prisma.shipment.findMany({
        where,
        orderBy: SORTS[q.sort],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        omit: { labelData: true, rateBreakup: true },
        include: {
          customer: { select: { code: true, name: true } },
          service: { select: { code: true, name: true } },
          invoice: { select: { invoiceNo: true } },
        },
      }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items: items.map((s) => this.redact(s, user)) };
  }

  /** ITD "Export" on All AWB Entry: the filtered list as CSV rows (header first, up to 20,000 AWBs). */
  async exportRows(q: ListShipmentsQuery, user: AuthUser): Promise<unknown[][]> {
    const rows = await prisma.shipment.findMany({
      where: shipmentListWhere(q, user), orderBy: SORTS[q.sort], take: MAX_EXPORT_ROWS,
      select: {
        awbNo: true, bookingDate: true, forwardingNo: true, referenceNo: true, pieces: true, actualWeight: true, chargeableWeight: true, productCode: true, status: true,
        originCountry: true, destCountry: true, destCity: true, shipper: true, consignee: true, contents: true, declaredValue: true, currency: true, paymentMode: true,
        taxableAmount: true, inScannedAt: true, deliveredAt: true,
        customer: { select: { code: true, name: true } }, service: { select: { code: true, vendor: { select: { code: true } } } }, invoice: { select: { invoiceNo: true } },
      },
    });
    const vendor = hasPermission(user.permissions, 'awb.vendor:view');
    const head = ['AWB Number', 'Booking Date', 'Forwarding Number', 'Reference', 'PCS', 'Actual Wt', 'Chargeable Wt', 'Customer Code', 'Customer', 'Product', 'Service', ...(vendor ? ['Vendor'] : []), 'Origin', 'Destination', 'Dest. City', 'Shipper', 'Consignee', 'Contents', 'Declared Value', 'Currency', 'Payment', 'Status', 'Inscan', 'Delivered', 'Invoice No.', 'Taxable Amount'];
    const name = (a: unknown) => ((a as { name?: string } | null)?.name ?? '');
    const lines = rows.map((r) => [r.awbNo, r.bookingDate.toISOString(), r.forwardingNo ?? '', r.referenceNo ?? '', r.pieces, Number(r.actualWeight), Number(r.chargeableWeight), r.customer.code, r.customer.name, r.productCode ?? '', r.service.code, ...(vendor ? [r.service.vendor.code] : []), r.originCountry, r.destCountry, r.destCity ?? '', name(r.shipper), name(r.consignee), r.contents ?? '', Number(r.declaredValue), r.currency, r.paymentMode, r.status, r.inScannedAt?.toISOString() ?? '', r.deliveredAt?.toISOString() ?? '', r.invoice?.invoiceNo ?? '', Number(r.taxableAmount)]);
    return [head, ...lines];
  }

  /** The bulk booking CSV template: header and one sample row. */
  importTemplateRows(): unknown[][] {
    return [IMPORT_COLUMNS.map((c) => c.replace('*', '')), [...IMPORT_SAMPLE]];
  }

  /**
   * Bulk booking from CSV text (see the template). Each row is validated and
   * booked on its own; the response says which rows failed and why.
   */
  async importCsv(b: ImportBody, user: AuthUser) {
    const rows = csvObjects(b.csv);
    if (!rows.length) throw new BadRequestError('CSV has no data rows');
    if (rows.length > MAX_IMPORT_ROWS) throw new BadRequestError(`Max ${MAX_IMPORT_ROWS} rows per import`);
    // only the customer / service codes used in the file
    const codes = (col: string) => [...new Set(rows.map((r) => (r[col] ?? '').toUpperCase()).filter(Boolean))];
    const [customers, services] = await Promise.all([
      prisma.customer.findMany({ where: { code: { in: codes('customer_code') } }, select: { id: true, code: true } }),
      prisma.service.findMany({ where: { code: { in: codes('service_code') } }, select: { id: true, code: true } }),
    ]);
    const cust = new Map(customers.map((c) => [c.code, c.id]));
    const svc = new Map(services.map((s) => [s.code, s.id]));
    const results: { row: number; ok: boolean; awbNo?: string; error?: string }[] = [];
    for (const [i, r] of rows.entries()) {
      const row = i + 2; // header is row 1
      try {
        const { customerCode, serviceCode, body } = rowToBooking(r);
        const customerId = cust.get(customerCode);
        const serviceId = svc.get(serviceCode);
        if (!customerId) throw new Error(`Unknown customer code "${customerCode}"`);
        if (!serviceId) throw new Error(`Unknown service code "${serviceCode}"`);
        const parsed = CreateShipmentSchema.safeParse({ ...body, customerId, serviceId });
        if (!parsed.success) throw new Error(parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '));
        if (b.dryRun) {
          results.push({ row, ok: true, awbNo: parsed.data.awbNo });
          continue;
        }
        const s = await this.create(parsed.data, user);
        results.push({ row, ok: true, awbNo: s.awbNo });
      } catch (e) {
        results.push({ row, ok: false, error: String((e as Error).message) });
      }
    }
    return { total: rows.length, ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, dryRun: b.dryRun, results };
  }

  /** ITD booking form sections (extra fields and carrier API blocks) for the web form. */
  async bookingFields() {
    const layout = await prisma.masterRecord.findUnique({ where: { type_code: BOOKING_FORM_KEY }, select: { data: true } });
    const hidden = ((layout?.data as { hidden?: string[] } | null)?.hidden ?? []).filter((g) => bookingSections().includes(g));
    return { ...bookingFieldCatalog(), sections: bookingSections(), hidden };
  }

  /** Booking form layout: sections hidden for everyone (a hidden section still shows when an AWB has data in it). */
  async setBookingLayout(b: BookingLayoutBody, user: AuthUser) {
    const bad = b.hidden.filter((g) => !bookingSections().includes(g));
    if (bad.length) throw new BadRequestError(`Unknown section: ${bad.join(', ')}`);
    const old = await prisma.masterRecord.findUnique({ where: { type_code: BOOKING_FORM_KEY } });
    const data = { hidden: [...new Set(b.hidden)] };
    const rec = old
      ? await prisma.masterRecord.update({ where: { id: old.id }, data: { data: toJson(data) } })
      : await prisma.masterRecord.create({ data: { ...BOOKING_FORM_KEY, name: 'Booking form layout', data: toJson(data), createdById: user.id } });
    await auditChange(prisma, user.id, 'master', rec.id, { hidden: (old?.data as { hidden?: string[] } | null)?.hidden ?? [] }, data, 'booking_layout');
    return this.bookingFields();
  }

  /** Every label print is logged: it drives the "label printed / printed again" alerts. */
  async logLabelPrint(ids: string[], user: AuthUser, kind: 'awb' | 'carrier') {
    if (ids.length) await prisma.auditLog.createMany({ data: ids.map((entityId) => ({ userId: user.id, entity: 'shipment', entityId, action: 'label_print', data: toJson({ kind }) })) });
  }

  /** Own AWB labels (ITD bulk label print): the shipments of the given AWB nos. or ids, in that order. Logs the print. */
  async awbLabels(ids: string, user: AuthUser) {
    const keys = [...new Set(ids.split(/[\s,]+/).filter(Boolean))].slice(0, MAX_LABELS);
    const list = [];
    for (const k of keys) list.push(await this.get(k, user));
    await this.logLabelPrint(list.map((s) => s.id), user, 'awb');
    return list;
  }

  /** One AWB's own label. Logs the print. */
  async awbLabel(id: string, user: AuthUser) {
    const s = await this.get(id, user);
    await this.logLabelPrint([s.id], user, 'awb');
    return s;
  }

  /** The carrier's label, logged as printed. */
  async carrierLabel(id: string, user: AuthUser) {
    const l = await this.label(id, user);
    await this.logLabelPrint([l.id], user, 'carrier');
    return l;
  }

  /** Data of the commercial / proforma invoice page: the AWB and its customer's export details. */
  async commercialInvoice(id: string, user: AuthUser) {
    const s = await this.get(id, user);
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { name: true, iec: true, gstin: true, adCode: true, lutNo: true } });
    return { shipment: s, customer };
  }

  private validateServiceRules(service: { maxPieces: number | null; maxWeightPerPiece: any; minWeightPerPiece: any; name: string }, pieces: number, boxes: { weight: number }[]) {
    if (service.maxPieces && pieces > service.maxPieces) throw new BadRequestError(`${service.name} allows max ${service.maxPieces} pieces`);
    for (const b of boxes) {
      if (service.maxWeightPerPiece && D(b.weight).gt(service.maxWeightPerPiece))
        throw new BadRequestError(`${service.name}: a box is over ${service.maxWeightPerPiece} kg`);
      if (service.minWeightPerPiece && D(b.weight).lt(service.minWeightPerPiece))
        throw new BadRequestError(`${service.name}: a box is under ${service.minWeightPerPiece} kg`);
    }
  }

  private async price(input: PriceInput, override?: SalesOverride | null) {
    const p = await this.contractPrice(input);
    return { ...p, data: { ...p.data, ...salesData(p.data.rateBreakup, p.data, override) } };
  }

  private async contractPrice(input: PriceInput) {
    const q = await ratesService.quoteService(input);
    if (!q.sale) throw new BadRequestError(q.error ?? 'No sale rate found');
    return {
      weights: q.weights,
      data: {
        actualWeight: q.weights.actualWeight,
        volumetricWeight: q.weights.volumetricWeight,
        chargeableWeight: q.weights.chargeableWeight,
        weightBasis: q.weights.basis ?? null,
        consignerWeight: input.consignerWeight ?? null,
        addWeight: input.addWeight ?? null,
        weightOverride: input.weightOverride ? toJson(input.weightOverride) : null,
        freight: q.sale.freight,
        fuelSurcharge: q.sale.fuelSurcharge,
        otherCharges: q.sale.otherCharges,
        taxableAmount: q.sale.taxableAmount,
        purchaseAmount: q.purchase?.taxableAmount ?? null,
        costVendorId: q.vendorId ?? null,
        rateBreakup: JSON.parse(JSON.stringify({ sale: q.sale, purchase: q.purchase })),
      },
    };
  }

  /**
   * ITD booking header: company, salesman, pickup request / time, e-way bill,
   * extra forwarding numbers, destination pincode (ODA / not serviceable).
   * Returns the Shipment columns to save. `prev` is the AWB being edited.
   */
  private async header(input: Partial<CreateShipmentInput>, customer: { id: string; billingCompanyId: string | null }, user: AuthUser, consignee: { country: string; pincode?: string | null } | null, origin: string, declaredValue: number, prev?: { ewayBillNo: string | null; companyId: string | null; serviceId?: string }) {
    const data: Record<string, unknown> = {};
    const pick = ['exportType', 'csbForm', 'incoterm', 'exportReason', 'igstPaid', 'forwardingNo2', 'forwardingNo3', 'mawbNo', 'commercialInvoiceNo', 'commercialInvoiceDate', 'ewayBillNo', 'poNumber', 'projectCode', 'remarks', 'codAmount', 'insuredValue', 'alertEmails'] as const;
    for (const k of pick) if (input[k] !== undefined) data[k] = input[k];
    if (input.appointmentAt !== undefined) data.appointmentAt = input.appointmentAt;
    if (input.bookingExtra !== undefined) data.bookingExtra = toJson(stripNulls(input.bookingExtra));
    if (input.materials !== undefined) data.materials = priceMaterials(input.materials);
    if (input.bookingExtra) await this.checkExtraRefs(input.bookingExtra);
    // Codes from the simple masters (Master > Product / Dispatch type / Insurance by).
    for (const [k, type, label] of [['productCode', 'product', 'Product'], ['dispatchType', 'dispatch-type', 'Dispatch type'], ['insuranceBy', 'insurance-by', 'Insurance by']] as const) {
      const v = input[k];
      if (v === undefined) continue;
      if (!v) {
        data[k] = null;
        continue;
      }
      const code = v.toUpperCase();
      const rec = await prisma.masterRecord.findFirst({ where: { type, code, active: true } });
      if (!rec) throw new BadRequestError(`${label} ${code} is not in the ${label.toLowerCase()} master`);
      data[k] = code;
    }
    if ((input.forwardingNo2 || input.forwardingNo3 || input.mawbNo) && !hasPermission(user.permissions, 'awb.vendor:edit')) {
      throw new ForbiddenError('Forwarding / MAWB numbers need awb.vendor:edit');
    }
    if (input.companyId !== undefined || !prev) {
      const companyId = input.companyId ?? customer.billingCompanyId;
      if (companyId) {
        const c = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
        if (!c) throw new BadRequestError('Company not found');
      }
      data.companyId = companyId ?? null;
    }
    if (input.salesmanId) {
      const u = await prisma.user.findUnique({ where: { id: input.salesmanId }, select: { active: true, customerId: true } });
      if (!u || !u.active || u.customerId) throw new BadRequestError('Salesman not found');
      data.salesmanId = input.salesmanId;
    }
    if (input.pickupRequestId) {
      const p = await prisma.pickupRequest.findUnique({ where: { id: input.pickupRequestId }, select: { customerId: true, pickupDate: true } });
      if (!p || p.customerId !== customer.id) throw new BadRequestError('Pickup request is not for this customer');
      data.pickupRequestId = input.pickupRequestId;
      if (!input.pickupAt) data.pickupAt = pickupSlot(p.pickupDate).at;
    }
    if (input.pickupAt) data.pickupAt = pickupSlot(input.pickupAt).at;
    // GST rule: goods moving inside India worth Rs 50,000 or more need an e-way bill.
    const eway = input.ewayBillNo !== undefined ? input.ewayBillNo : prev?.ewayBillNo;
    if (consignee && origin === 'IN' && consignee.country === 'IN' && declaredValue >= EWAY_LIMIT && !eway && !(await this.ewayExempt(input.serviceId ?? prev?.serviceId))) {
      throw new BadRequestError(`E-way bill no. is needed for goods worth Rs ${EWAY_LIMIT.toLocaleString('en-IN')} or more inside India`);
    }
    if (consignee?.pincode) {
      const pin = await prisma.pincode.findUnique({ where: { country_pincode: { country: consignee.country, pincode: consignee.pincode.trim().toUpperCase() } } });
      if (pin && !pin.serviceable) throw new BadRequestError(`Pincode ${pin.pincode} is not serviceable`);
      data.isOda = !!pin?.oda;
    } else if (consignee) {
      data.isOda = false;
    }
    return data;
  }

  /** Saves the booking's shipper / consignee to the customer's address book when a code is given. */
  private async saveAddresses(customerId: string, input: CreateShipmentInput) {
    for (const [kind, code, a] of [['SHIPPER', input.saveShipperAs, input.shipper], ['CONSIGNEE', input.saveConsigneeAs, input.consignee]] as const) {
      if (!code) continue;
      const row = { name: a.name, company: a.company, phone: a.phone, email: a.email || null, line1: a.line1, line2: a.line2, city: a.city, state: a.state, pincode: a.pincode, country: a.country, taxId: a.taxId };
      await prisma.addressBook.upsert({
        where: { customerId_kind_code: { customerId, kind, code: code.toUpperCase() } },
        create: { customerId, kind, code: code.toUpperCase(), ...row, useCount: 1, lastUsedAt: new Date() },
        update: { ...row, useCount: { increment: 1 }, lastUsedAt: new Date(), active: true },
      });
    }
  }

  /** Hub / vendor / staff picked in the ITD booking extras must exist. */
  private async checkExtraRefs(x: BookingExtra) {
    const one = async (id: unknown, find: (id: string) => Promise<unknown>, label: string) => {
      if (typeof id === 'string' && id && !(await find(id))) throw new BadRequestError(`${label} not found`);
    };
    await one(x.destHubId, (id) => prisma.hub.findUnique({ where: { id }, select: { id: true } }), 'Destination hub');
    await one(x.coVendorId, (id) => prisma.vendor.findUnique({ where: { id }, select: { id: true } }), 'Co-vendor');
    await one(x.pickupBoyId, (id) => prisma.user.findFirst({ where: { id, customerId: null, active: true }, select: { id: true } }), 'Pickup boy');
  }

  /** Value confirm (ITD popup) and export checks; returns the declared value to save and the CSB form. */
  private exportChecks(input: { currency: string; declaredValue: number; items: { quantity: number; unitValue: number; description: string; hsCode?: string; igstAmount?: number }[]; confirmValue?: boolean; exportType?: string | null; csbForm?: string | null; igstPaid?: boolean | null; docType: string },
    origin: string, dest: string, pieces: number, customer: { iec: string | null; adCode: string | null; lutNo: string | null; lutValidTill: Date | null; gstin: string | null }, before?: { value: number; currency: string }) {
    const declared = input.declaredValue > 0 ? input.declaredValue : itemsTotal(input.items);
    const limit = valueNeedsConfirm(input.currency, declared);
    const unchanged = before && before.value === declared && before.currency === input.currency;
    if (limit !== null && !input.confirmValue && !unchanged) {
      throw new ConflictError(`Declared value ${input.currency} ${declared} is above ${input.currency} ${limit}. Is the value right?`, { code: 'CONFIRM_VALUE' });
    }
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const problems = exportProblems({ originCountry: origin, destCountry: dest, docType: input.docType, exportType: input.exportType, csbForm: input.csbForm, pieces, igstPaid: !!input.igstPaid, items: input.items, customer, today });
    if (problems.length) throw new BadRequestError(problems.join('. '));
    const exporting = origin === 'IN' && dest !== 'IN';
    const csbForm = input.csbForm ?? (exporting && input.exportType ? csbFor(input.exportType, input.docType, !!customer.iec) : undefined);
    return { declared, csbForm };
  }

  /** A product from the product master decides document / non-document (before pricing and export checks). */
  private async productFormat(input: { productCode?: string; docType?: 'DOX' | 'NDOX' }) {
    if (!input.productCode) return;
    const rec = await prisma.masterRecord.findFirst({ where: { type: 'product', code: input.productCode.toUpperCase(), active: true } });
    const format = (rec?.data as any)?.format;
    if (format === 'DOX' || format === 'NDOX') input.docType = format;
  }

  /** An accepted spot rate (ITD Spot Rate Requests) becomes the AWB's sales billing. */
  private async spotRate(requestNo: string, customerId: string, serviceId: string, destCountry: string) {
    const r = await prisma.spotRateRequest.findUnique({ where: { requestNo: requestNo.trim().toUpperCase() } });
    if (!r || r.customerId !== customerId) throw new BadRequestError(`Spot rate ${requestNo} not found for this customer`);
    if (r.status !== 'ACCEPTED') throw new BadRequestError(`Spot rate ${r.requestNo} is ${r.status.toLowerCase()}; only an accepted quote can be used`);
    if (r.validTill && r.validTill < new Date()) throw new BadRequestError(`Spot rate ${r.requestNo} expired on ${r.validTill.toISOString().slice(0, 10)}`);
    if (r.serviceId && r.serviceId !== serviceId) throw new BadRequestError(`Spot rate ${r.requestNo} was quoted for another service`);
    if (r.destCountry !== destCountry) throw new BadRequestError(`Spot rate ${r.requestNo} was quoted for ${r.destCountry}`);
    const other = Number(r.otherCharges ?? 0);
    const override: SalesOverride = {
      freightPerKg: Number(r.freightPerKg ?? 0), fscPercent: Number(r.fscPercent ?? 0),
      charges: other > 0 ? [{ code: 'SPOT', name: `Spot rate ${r.requestNo} other charges`, amount: other, applyFsc: false, taxable: true }] : [],
    };
    return { id: r.id, requestNo: r.requestNo, override };
  }

  async create(input: CreateShipmentInput, user: AuthUser) {
    await this.productFormat(input);
    const [customer, service] = await Promise.all([
      prisma.customer.findUnique({ where: { id: input.customerId } }),
      prisma.service.findUnique({ where: { id: input.serviceId }, include: { vendor: true } }),
    ]);
    if (!customer || !customer.active) throw new BadRequestError('Customer not found or inactive');
    if (!service || !service.active) throw new BadRequestError('Service not found or inactive');
    if (user.customerId && user.customerId !== customer.id) throw new ForbiddenError('Forbidden');
    if (user.serviceModes?.length && !user.serviceModes.includes(service.mode)) throw new ForbiddenError(`You can only book ${user.serviceModes.join(' / ')} services`);
    if (input.hubId && user.hubIds.length && !user.permissions.includes('*') && !user.hubIds.includes(input.hubId)) {
      throw new ForbiddenError('You are not assigned to this hub');
    }

    const pieces = input.pieces ?? piecesOf(input.boxes);
    const exp = this.exportChecks({ ...input, igstPaid: input.igstPaid || input.bookingExtra?.csbv?.bondUt === 'IGST_PAID' }, input.shipper.country, input.consignee.country, pieces, withCsbv(customer, input.bookingExtra?.csbv));
    const bx = input.bookingExtra as BookingExtra | undefined;
    const raisePickup = !!bx?.pickupRequest && !input.pickupRequestId;
    const pickupHubId = input.hubId ?? customer.originHubId;
    if (raisePickup && !pickupHubId) throw new BadRequestError('Pick the origin hub to raise a pickup request');
    if (input.weightOverride && !hasPermission(user.permissions, 'awb.weight:manual')) throw new ForbiddenError('Typing weights by hand needs awb.weight:manual');
    this.validateServiceRules(service, pieces, input.boxes);
    const bookingDate = input.bookingDate ?? new Date();
    const header = await this.header(input, customer, user, input.consignee, input.shipper.country, input.declaredValue);
    let salesOverride: SalesOverride | null = input.salesBilling ?? null;
    if (salesOverride && !hasPermission(user.permissions, 'awb.sales:edit')) throw new ForbiddenError('Changing sales billing needs awb.sales:edit');
    const spot = input.spotRequestNo ? await this.spotRate(input.spotRequestNo, customer.id, service.id, input.consignee.country) : null;
    if (spot) salesOverride = spot.override;
    const routeCtx = routeRule(input.shipper, input.consignee, {
      paymentMode: input.paymentMode, insuranceBy: input.insuranceBy, dispatchType: input.dispatchType, incoterm: input.incoterm, csbForm: exp.csbForm ?? input.csbForm, destHubId: (input.bookingExtra as BookingExtra | undefined)?.destHubId ?? null,
    });
    const priced = await this.price({
      customerId: customer.id,
      serviceId: service.id,
      destCountry: input.consignee.country,
      docType: input.docType,
      actualWeight: input.actualWeight,
      boxes: input.boxes,
      at: bookingDate,
      consignerWeight: input.consignerWeight,
      addWeight: input.addWeight,
      weightOverride: input.weightOverride,
      rule: {
        productCode: input.productCode, originHubId: input.hubId ?? null, destPincode: input.consignee.pincode ?? null, destOda: !!header.isOda,
        declaredValue: input.declaredValue, contents: input.contents ?? null, pieces, ...routeCtx,
      },
    }, salesOverride);
    const ruleCtx: RuleContext = {
      at: bookingDate, customerId: customer.id, serviceId: service.id, vendorId: priced.data.costVendorId ?? service.vendorId, productCode: input.productCode,
      originHubId: input.hubId ?? null, destCountry: input.consignee.country, destPincode: input.consignee.pincode ?? null, destOda: !!header.isOda, pieces,
      actualWeight: Number(priced.data.actualWeight), chargeableWeight: Number(priced.data.chargeableWeight), declaredValue: input.declaredValue, contents: input.contents ?? null, docType: input.docType,
      volumetricWeight: Number(priced.data.volumetricWeight), ...routeCtx,
    };
    await rulesService.checkServiceMapping(ruleCtx);
    await rulesService.checkRouteSwitches(ruleCtx, service, input.codAmount);
    checkBookingRules(customer, service, {
      referenceNo: input.referenceNo, contents: input.contents, docType: input.docType, declaredValue: exp.declared,
      pieces, actualWeight: Number(priced.data.actualWeight), chargeableWeight: Number(priced.data.chargeableWeight), consigneeLine1: input.consignee.line1,
      volumetricWeight: Number(priced.data.volumetricWeight), boxes: input.boxes, volumetricDivisor: service.volumetricDivisor,
      poNumber: input.poNumber, consigneeState: input.consignee.state, items: input.items, csbForm: exp.csbForm ?? input.csbForm,
    });
    // Salesman 1 of the customer is the AWB's salesman unless one was picked.
    if (!header.salesmanId && customer.salesmanId) header.salesmanId = customer.salesmanId;
    const tat = await rulesService.expectedDelivery(ruleCtx);

    // Prepaid customers: a normal (credit) booking is paid from the wallet.
    const paymentMode = customer.walletEnabled && input.paymentMode === 'CREDIT' ? 'WALLET' : input.paymentMode;
    if (paymentMode === 'WALLET' && !customer.walletEnabled) throw new BadRequestError(`Wallet is not switched on for ${customer.code}`);
    const holdReason = await this.checkLimits(customer, paymentMode, priced.data.taxableAmount, user, priced.data.nonTaxableAmount, input.confirmOverLimit);

    const shipment = await prisma.$transaction(async (tx) => {
      // ITD customer "AWB no. auto generate" with its own prefix
      const opts = customerSection(customer.settings, 'options');
      const awbNo = input.awbNo?.toUpperCase() ?? (await this.nextAwbNo(tx, switchOn(customer.settings, 'is_awb_auto_generate') && opts.awbNoPrefix ? opts.awbNoPrefix : undefined));
      if (input.awbNo && (await tx.shipment.findUnique({ where: { awbNo } }))) {
        throw new BadRequestError(`AWB ${awbNo} already exists`);
      }
      // stock out of the customer's inventory (fills inventoryId / no. on the lines)
      const materials = header.materials ? await moveStock(tx, customer.id, header.materials as Material[], -1) : undefined;
      const created = await tx.shipment.create({
        data: {
          awbNo,
          // ITD service switch: the AWB no. is also the forwarding no. (own network services)
          ...(switchOn(service.settings, 'copy_awb_on_forwording_no_awb_entry') ? { forwardingNo: awbNo } : {}),
          bookingDate,
          customerId: customer.id,
          serviceId: service.id,
          hubId: input.hubId,
          docType: input.docType,
          referenceNo: input.referenceNo,
          shipper: toJson(input.shipper),
          consignee: toJson(input.consignee),
          originCountry: input.shipper.country,
          destCountry: input.consignee.country,
          destCity: input.consignee.city,
          destPincode: input.consignee.pincode,
          pieces,
          declaredValue: exp.declared,
          currency: input.currency,
          contents: input.contents,
          csbForm: exp.csbForm,
          paymentMode,
          createdById: user.id,
          ...header,
          materials: toJson(materials),
          ...(salesOverride ? { salesOverride: toJson(salesOverride), salesEditedAt: new Date(), salesEditedById: user.id } : {}),
          ...(holdReason ? { onHold: true, holdReason, heldAt: new Date() } : {}),
          ...priced.data,
          expectedDeliveryAt: tat?.at ?? null,
          tatDays: tat?.days ?? null,
          boxes: { create: input.boxes },
          items: { create: input.items },
          events: {
            create: { code: 'BOOKED', description: 'Shipment booked', eventAt: bookingDate, source: 'SYSTEM', createdById: user.id },
          },
        },
      });
      if (paymentMode === 'WALLET') await settleShipment(tx, created.id, user.id, hasPermission(user.permissions, 'accounts:credit_override'));
      if (raisePickup) {
        // ITD "Pick up request: yes" raises a pickup for this AWB (pickup modal address, else the shipper)
        const pk = input.bookingExtra?.pickup ?? {};
        const from = pk.fromType === 'PICKUP_ADDRESS' && input.bookingExtra?.pickupAddress ? input.bookingExtra.pickupAddress : pk.line1 ? pk : input.shipper;
        const extra = input.bookingExtra as BookingExtra;
        const when = pk.date ?? extra.pickupDate;
        const pickup = await tx.pickupRequest.create({
          data: {
            pickupNo: await nextNumber(tx, `PU${yymmdd()}`, 4),
            customerId: customer.id, hubId: pickupHubId!, createdById: user.id,
            contactName: (from as any).name || input.shipper.name, phone: (from as any).phone || input.shipper.phone,
            address: toJson({ line1: (from as any).line1 ?? input.shipper.line1, line2: [(from as any).line2, (from as any).line3].filter(Boolean).join(', ') || undefined, city: (from as any).city ?? input.shipper.city, state: (from as any).state, pincode: (from as any).pincode }),
            pickupDate: when ? new Date(`${when}T${extra.pickupTime ?? '10:00'}:00+05:30`) : bookingDate,
            timeSlot: pk.slot, remarks: pk.remarks, pieces, weight: priced.data.actualWeight as any,
            tokenNo: extra.tokenNo, poNumber: input.poNumber, estimateNo: extra.estimateNo, serviceCode: service.code,
          },
        });
        await tx.shipment.update({ where: { id: created.id }, data: { pickupRequestId: pickup.id } });
      }
      return created;
    });
    await audit(prisma, user.id, 'shipment', shipment.id, 'create', spot ? { spotRequestNo: spot.requestNo } : undefined);
    if (spot) await prisma.spotRateRequest.update({ where: { id: spot.id }, data: { status: 'USED', shipmentId: shipment.id } });
    await this.saveAddresses(customer.id, input);

    let carrierError: string | undefined;
    if (input.bookWithCarrier ?? service.autoBook) {
      try {
        await this.bookWithCarrier(shipment.id, user);
      } catch (e) {
        carrierError = (e as Error).message;
        log.warn(`Carrier booking failed for ${shipment.awbNo}: ${carrierError}`);
      }
    }
    const full = await this.get(shipment.id, user);
    return carrierError ? { ...full, carrierError } : full;
  }

  /**
   * ITD "Clone": a new AWB with the same customer, service, addresses, boxes,
   * items and export details. Numbers that belong to one shipment only
   * (forwarding, MAWB, e-way bill, commercial invoice) are not copied, the
   * price is worked out again from today's contract, and the reason is kept
   * on both AWBs' history.
   */
  async clone(id: string, opts: { reason: string; copyBoxes?: boolean; confirmOverLimit?: boolean }, user: AuthUser) {
    const src = await prisma.shipment.findFirst({ where: { AND: [{ id }, this.hubScope(user)] }, include: { boxes: true, items: true } });
    if (!src || (user.customerId && src.customerId !== user.customerId)) throw new NotFoundError('Shipment not found');
    const n = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));
    const str = (v: string | null) => v ?? undefined;
    const copyBoxes = opts.copyBoxes ?? true;
    const parsed = CreateShipmentSchema.safeParse({
      customerId: src.customerId,
      serviceId: src.serviceId,
      hubId: str(src.hubId),
      docType: src.docType,
      referenceNo: str(src.referenceNo),
      shipper: stripNulls(src.shipper),
      consignee: stripNulls(src.consignee),
      pieces: copyBoxes ? src.pieces : undefined,
      // boxes carry the weight; without them the clone keeps the original actual weight
      actualWeight: copyBoxes && src.boxes.length ? undefined : n(src.actualWeight),
      consignerWeight: n(src.consignerWeight),
      addWeight: n(src.addWeight),
      boxes: copyBoxes ? src.boxes.map((b) => ({ length: n(b.length), breadth: n(b.breadth), height: n(b.height), weight: n(b.weight), count: b.count ?? 1 })) : [],
      items: src.items.map((i) => stripNulls({ description: i.description, hsCode: i.hsCode, quantity: i.quantity, unitValue: n(i.unitValue), unit: i.unit, weight: n(i.weight), countryOfOrigin: i.countryOfOrigin, igstRate: n(i.igstRate), igstAmount: n(i.igstAmount) })),
      declaredValue: n(src.declaredValue),
      currency: src.currency,
      contents: str(src.contents),
      paymentMode: src.paymentMode,
      exportType: str(src.exportType),
      csbForm: str(src.csbForm),
      incoterm: str(src.incoterm),
      exportReason: str(src.exportReason),
      igstPaid: src.igstPaid ?? undefined,
      confirmValue: true, // the value was already confirmed on the original
      companyId: str(src.companyId),
      salesmanId: str(src.salesmanId),
      poNumber: str(src.poNumber),
      projectCode: str(src.projectCode),
      productCode: str(src.productCode),
      dispatchType: str(src.dispatchType),
      insuranceBy: str(src.insuranceBy),
      remarks: str(src.remarks),
      codAmount: n(src.codAmount),
      insuredValue: n(src.insuredValue),
      alertEmails: str(src.alertEmails),
      confirmOverLimit: opts.confirmOverLimit,
      bookWithCarrier: false,
    });
    if (!parsed.success) throw new BadRequestError(`This AWB cannot be cloned as it is: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    const input = parsed.data;
    const created: any = await this.create(input, user);
    await prisma.shipment.update({ where: { id: created.id }, data: { clonedFromId: src.id, cloneReason: opts.reason } });
    await audit(prisma, user.id, 'shipment', src.id, 'clone', { reason: opts.reason, newAwbNo: created.awbNo });
    await audit(prisma, user.id, 'shipment', created.id, 'cloned_from', { reason: opts.reason, fromAwbNo: src.awbNo });
    return { ...created, clonedFromId: src.id, cloneReason: opts.reason };
  }

  /** Service / vendor switch "Do not check e-way bill validations". */
  private async ewayExempt(serviceId: string | undefined | null) {
    if (!serviceId) return false;
    const sv = await prisma.service.findUnique({ where: { id: serviceId }, select: { settings: true, vendor: { select: { settings: true } } } });
    return !!sv && (switchOn(sv.settings, 'do_not_check_eway_bill_validations') || switchOn(sv.vendor.settings, 'do_not_check_eway_bill_validations'));
  }

  /**
   * Credit limit (CREDIT bookings; 0 = no limit) and aging limit (oldest unpaid
   * invoice). Crossing either blocks the booking, or books it on hold when the
   * customer is set to HOLD. Users with accounts:credit_override are not stopped.
   * Returns the hold reason, if any.
   */
  private async checkLimits(customer: { id: string; code: string; creditLimit: unknown; settings: unknown }, paymentMode: string, taxable: unknown, user: AuthUser, nonTaxable: unknown = 0, confirmed = false): Promise<string | null> {
    if (hasPermission(user.permissions, 'accounts:credit_override')) return null;
    const cfg = billingSettings(customer.settings);
    const problems: string[] = [];
    const limit = D(customer.creditLimit as any);
    if (paymentMode === 'CREDIT' && limit.gt(0)) {
      const { exposure } = await customerExposure(prisma, customer.id);
      const after = exposure.add(D(taxable as any).mul(1 + gstRate() / 100)).add(D(nonTaxable as any));
      if (after.gt(limit)) problems.push(`Credit limit crossed for ${customer.code}: limit ${money(limit)}, outstanding + unbilled after this booking ${money(after)}`);
    }
    if (cfg.agingLimitDays > 0 && paymentMode !== 'WALLET') {
      const open = (await invoiceOutstanding(prisma, { customerId: customer.id })).filter((i) => i.outstanding.gt(0));
      const oldest = open.reduce<Date | null>((m, i) => (!m || i.invoiceDate < m ? i.invoiceDate : m), null);
      const age = oldest ? Math.floor((Date.now() - oldest.getTime()) / 86_400_000) : 0;
      if (oldest && age > cfg.agingLimitDays) problems.push(`Unpaid invoice ${age} days old for ${customer.code} (limit ${cfg.agingLimitDays} days)`);
    }
    if (!problems.length) return null;
    // Customer switches win over the billing setting: block > admin hold > allow.
    const st = customer.settings;
    const action = switchOn(st, 'dont_allow_booking_if_credit_limit_breached_cust') ? 'BLOCK'
      : switchOn(st, 'auto_admin_hold_on_credit_limit_breach') ? 'HOLD'
      : switchOn(st, 'add_docket_credit_breached') ? 'ALLOW'
      : cfg.limitAction;
    if (action === 'ALLOW') return null;
    if (action === 'HOLD') return problems.join('; ');
    // "Ask": the booking form shows the problem and books only when the user confirms.
    if (action === 'CONFIRM') {
      if (confirmed) return null;
      throw new ConflictError(`${problems.join('; ')}. Book anyway?`, { code: 'CONFIRM_OVER_LIMIT' });
    }
    throw new BadRequestError(`${problems.join('; ')}. Ask accounts to collect payment or raise the limit.`);
  }

  /** Office hold: the AWB is not bagged, put on a DRS, booked with the carrier or invoiced until released. */
  async hold(id: string, on: boolean, reason: string | undefined, user: AuthUser) {
    const found = await this.get(id, user);
    const s = await prisma.shipment.findUniqueOrThrow({ where: { id: found.id } });
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    if (on && s.onHold) throw new BadRequestError(`Already on hold: ${s.holdReason ?? ''}`);
    if (!on && !s.onHold) throw new BadRequestError('Not on hold');
    if (on && s.invoiceId) throw new BadRequestError('Already invoiced; cancel the invoice first');
    if (!on && !hasPermission(user.permissions, 'customers:update')) {
      const c = await prisma.customer.findUnique({ where: { id: s.customerId }, select: { code: true, settings: true } });
      if (c && switchOn(c.settings, 'do_not_allow_unhold')) throw new BadRequestError(`Hold on ${c.code} AWBs can only be released by an admin`);
    }
    await prisma.shipment.update({
      where: { id: s.id },
      data: on
        ? { onHold: true, holdReason: reason, heldAt: new Date(), heldById: user.id, events: { create: { code: 'HOLD', description: `Held by office: ${reason}`, eventAt: new Date(), source: 'MANUAL', createdById: user.id } } }
        : { onHold: false, events: { create: { code: 'RELEASED', description: `Hold released${reason ? `: ${reason}` : ''}`, eventAt: new Date(), source: 'MANUAL', createdById: user.id } } },
    });
    await audit(prisma, user.id, 'shipment', s.id, on ? 'hold' : 'unhold', { reason, previousReason: s.holdReason });
    return this.get(s.id, user);
  }

  /**
   * Sales billing tab: manual freight / FSC / charges / discount / reverse total.
   * `null` puts the AWB back on the contract price. Kept on the AWB and applied
   * again when weight or service changes; the wallet is re-settled.
   */
  async setSalesBilling(id: string, override: SalesOverride | null, user: AuthUser) {
    const found = await this.get(id, user);
    const s = await prisma.shipment.findUniqueOrThrow({ where: { id: found.id } });
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    if (s.invoiceId) throw new BadRequestError('Shipment is already invoiced. Cancel the invoice (or raise a credit / debit note) to change the amount.');
    const data = salesData(s.rateBreakup, s, override);
    await prisma.$transaction(async (tx) => {
      await tx.shipment.update({
        where: { id: s.id },
        data: { ...data, salesOverride: override ? toJson(override) : null, salesEditedAt: override ? new Date() : null, salesEditedById: override ? user.id : null },
      });
      await settleShipment(tx, s.id, user.id, hasPermission(user.permissions, 'accounts:credit_override'));
    });
    await audit(prisma, user.id, 'shipment', s.id, 'sales_billing', { before: { freight: s.freight, taxableAmount: s.taxableAmount, override: s.salesOverride }, after: { freight: data.freight, taxableAmount: data.taxableAmount, override } });
    return this.get(s.id, user);
  }

  /** Everything that happened to an AWB: tracking events and the office audit trail, newest first. */
  async history(id: string, user: AuthUser) {
    const s = await this.get(id, user);
    const logs = await prisma.auditLog.findMany({ where: { entity: 'shipment', entityId: s.id }, orderBy: { createdAt: 'desc' } });
    const ids = [...new Set([...logs.map((l) => l.userId), ...(s.events as { createdById?: string | null }[]).map((e) => e.createdById)].filter(Boolean) as string[])];
    const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const rows = [
      ...logs.map((l) => ({ at: l.createdAt, kind: 'change' as const, action: l.action, by: l.userId ? users.get(l.userId) ?? '' : 'System', detail: l.data })),
      ...(s.events as { eventAt: Date; code: string; description: string; location?: string | null; source: string; createdById?: string | null }[]).map((e) => ({
        at: e.eventAt, kind: 'tracking' as const, action: e.code, by: e.createdById ? users.get(e.createdById) ?? '' : e.source === 'CARRIER' ? 'Carrier' : 'System', detail: { description: e.description, location: e.location },
      })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    return { awbNo: s.awbNo, rows };
  }

  async get(idOrAwb: string, user: AuthUser) {
    const s = await prisma.shipment.findFirst({
      where: { AND: [{ OR: [{ id: idOrAwb }, { awbNo: idOrAwb.toUpperCase() }] }, this.hubScope(user)] },
      include: {
        customer: { select: { id: true, code: true, name: true, settings: true } },
        service: { include: { vendor: { select: { id: true, code: true, name: true, carrierCode: true } } } },
        hub: true,
        boxes: true,
        items: true,
        events: { orderBy: { eventAt: 'desc' } },
        bag: { select: { id: true, bagNo: true, manifest: { select: { id: true, manifestNo: true } } } },
        invoice: { select: { id: true, invoiceNo: true } },
        carrierLogs: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
      omit: { labelData: true },
    });
    if (!s) throw new NotFoundError('Shipment not found');
    if (user.customerId && s.customerId !== user.customerId) throw new NotFoundError('Shipment not found');
    const { settings, ...customer } = s.customer;
    const out: Record<string, any> = { ...this.redact({ ...s, customer }, user), manualPdfEmail: !user.customerId && switchOn(settings, 'manual_docket_pdf_email'),
      // customer switches for the AWB page
      editAwbNo: !user.customerId && switchOn(settings, 'enable_edited_awb_no') && !s.carrierStatus && !s.invoiceId && !s.bagId,
      hideLabelPrint: switchOn(settings, 'hide_label_print_in_awb_entry') && !switchOn(settings, 'ignore_all_setting_and_allow_cust_to_print_label') };
    if (!hasPermission(user.permissions, 'awb.vendor:view')) {
      out.service = { id: s.service.id, code: s.service.code, name: s.service.name };
    }
    return out;
  }

  private async assertEditable(s: { id: string; invoiceId: string | null; bagId: string | null; status: string }, user: AuthUser) {
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    // A split AWB counts as bagged as soon as any of its parts is in a bag.
    const [bagParts, inv] = await Promise.all([
      s.bagId ? 0 : prisma.shipmentPart.count({ where: { shipmentId: s.id, bagId: { not: null } } }),
      s.invoiceId ? prisma.invoice.findUnique({ where: { id: s.invoiceId }, select: { invoiceNo: true, locked: true } }) : null,
    ]);
    const partBagged = bagParts > 0;
    if (inv) {
      if (inv.locked) throw new ForbiddenError(`Invoice ${inv.invoiceNo} is locked. Unlock the invoice to edit this AWB.`);
    }
    if ((s.invoiceId || s.bagId || partBagged) && !hasPermission(user.permissions, 'awb:unlock')) {
      throw new ForbiddenError('Shipment is invoiced or bagged. Needs awb:unlock permission to edit.');
    }
  }

  async update(id: string, input: UpdateShipmentInput, user: AuthUser) {
    await this.productFormat(input);
    const s = await prisma.shipment.findUnique({ where: { id }, include: { boxes: true, items: true } });
    if (!s) throw new NotFoundError('Not Found');
    await this.assertEditable(s, user);
    const weightChange = !!input.boxes || input.actualWeight !== undefined || input.consignerWeight !== undefined || input.addWeight !== undefined || input.weightOverride !== undefined;
    if (input.weightOverride && !hasPermission(user.permissions, 'awb.weight:manual')) throw new ForbiddenError('Typing weights by hand needs awb.weight:manual');
    if (weightChange && (await prisma.shipmentPart.count({ where: { shipmentId: s.id } }))) {
      throw new BadRequestError('This AWB is split into parts. Remove the split before changing pieces or weight.');
    }
    if (s.invoiceId && (weightChange || input.serviceId || input.consignee)) {
      throw new BadRequestError('Shipment is already invoiced. Cancel the invoice before changing weight, service or destination.');
    }
    if (input.serviceId && input.serviceId !== s.serviceId && !hasPermission(user.permissions, 'awb.vendor:edit')) {
      throw new ForbiddenError('Changing service needs awb.vendor:edit');
    }
    if (s.inScannedAt && weightChange && !hasPermission(user.permissions, 'awb.weight:edit_after_inscan')) {
      throw new ForbiddenError('Weight can not be changed after in-scan');
    }

    let awbNo: string | undefined;
    if (input.awbNo && input.awbNo !== s.awbNo) {
      const c = await prisma.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { code: true, settings: true } });
      if (!switchOn(c.settings, 'enable_edited_awb_no')) throw new BadRequestError(`AWB no. cannot be changed for ${c.code} (switch "Enable edited AWB no." is off)`);
      if (s.carrierStatus || s.labelData || s.invoiceId || s.bagId) throw new BadRequestError('AWB no. cannot be changed once it is booked with the carrier, bagged or invoiced');
      if (await prisma.shipment.count({ where: { awbNo: input.awbNo } })) throw new BadRequestError(`AWB no. ${input.awbNo} is already used`);
      awbNo = input.awbNo;
    }
    const serviceId = input.serviceId ?? s.serviceId;
    const consignee = (input.consignee ?? s.consignee) as unknown as Address;
    const boxes = input.boxes ?? s.boxes.map((b) => ({ length: b.length.toNumber(), breadth: b.breadth.toNumber(), height: b.height.toNumber(), weight: b.weight.toNumber(), count: b.count }));
    const [service, cust] = await Promise.all([
      prisma.service.findUniqueOrThrow({ where: { id: serviceId } }),
      prisma.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { id: true, billingCompanyId: true, iec: true, adCode: true, lutNo: true, lutValidTill: true, gstin: true } }),
    ]);
    const pieces = input.pieces ?? (input.boxes ? piecesOf(input.boxes) : s.pieces);
    this.validateServiceRules(service, pieces, boxes);

    const priced = await this.price({
      customerId: s.customerId,
      serviceId,
      destCountry: consignee.country,
      docType: input.docType ?? s.docType,
      actualWeight: input.actualWeight ?? (input.boxes ? undefined : s.inScanWeight?.toNumber() ?? s.actualWeight.toNumber()),
      boxes,
      at: s.bookingDate,
      consignerWeight: input.consignerWeight !== undefined ? input.consignerWeight : s.consignerWeight?.toNumber() ?? null,
      addWeight: input.addWeight !== undefined ? input.addWeight : s.addWeight?.toNumber() ?? null,
      weightOverride: input.weightOverride !== undefined ? input.weightOverride : (s.weightOverride as WeightOverride | null),
      rule: {
        productCode: input.productCode ?? s.productCode, originHubId: s.hubId, destPincode: consignee.pincode ?? null, destOda: s.isOda,
        declaredValue: input.declaredValue ?? Number(s.declaredValue), contents: input.contents ?? s.contents, pieces,
        ...routeRule((input.shipper ?? s.shipper) as unknown as Address, consignee, {
          paymentMode: input.paymentMode ?? s.paymentMode, insuranceBy: input.insuranceBy ?? s.insuranceBy, dispatchType: input.dispatchType ?? s.dispatchType,
          incoterm: input.incoterm ?? s.incoterm, csbForm: input.csbForm ?? s.csbForm,
          destHubId: ((input.bookingExtra ?? s.bookingExtra) as BookingExtra | null)?.destHubId ?? null,
        }),
      },
    }, s.salesOverride as SalesOverride | null);

    let exp: { declared: number; csbForm?: string } | null = null;
    if (input.items || input.declaredValue !== undefined || input.currency || input.exportType || input.csbForm || input.igstPaid !== undefined || input.consignee || input.boxes || input.pieces) {
      const items = input.items ?? s.items.map((i) => ({ description: i.description, hsCode: i.hsCode ?? undefined, quantity: i.quantity, unitValue: Number(i.unitValue), igstAmount: i.igstAmount === null ? undefined : Number(i.igstAmount) }));
      exp = this.exportChecks(
        {
          currency: input.currency ?? s.currency, declaredValue: input.declaredValue ?? Number(s.declaredValue), items, confirmValue: input.confirmValue,
          exportType: input.exportType ?? s.exportType, csbForm: input.csbForm ?? s.csbForm, igstPaid: input.igstPaid ?? s.igstPaid, docType: input.docType ?? s.docType,
        },
        input.shipper?.country ?? s.originCountry, consignee.country, pieces, withCsbv(cust, (input.bookingExtra ?? (s.bookingExtra as BookingExtra | null))?.csbv),
        { value: Number(s.declaredValue), currency: s.currency }, // a value already confirmed at booking is not asked again
      );
    }
    const header = await this.header(input as Partial<CreateShipmentInput>, cust, user, input.consignee || input.declaredValue !== undefined || input.ewayBillNo !== undefined ? consignee : null, (input.shipper?.country ?? s.originCountry), input.declaredValue ?? Number(s.declaredValue), s);

    // ITD recomputes the expected delivery date when the route changes (service, destination, hub or product).
    let expectedDeliveryAt: Date | null | undefined;
    let tatDays: number | null | undefined;
    if (input.serviceId || input.consignee || input.hubId || input.productCode) {
      const tat = await rulesService.expectedDelivery({
        at: s.bookingDate, customerId: s.customerId, serviceId, vendorId: priced.data.costVendorId ?? service.vendorId, productCode: input.productCode ?? s.productCode,
        originHubId: input.hubId ?? s.hubId, destHubId: ((input.bookingExtra ?? s.bookingExtra) as BookingExtra | null)?.destHubId ?? null, destCountry: consignee.country, destPincode: consignee.pincode ?? null, destOda: s.isOda, pieces,
        actualWeight: Number(priced.data.actualWeight), chargeableWeight: Number(priced.data.chargeableWeight), declaredValue: input.declaredValue ?? Number(s.declaredValue), contents: input.contents ?? s.contents, docType: input.docType ?? s.docType,
      });
      expectedDeliveryAt = tat?.at ?? null;
      tatDays = tat?.days ?? null;
    }
    if (input.paymentMode === 'WALLET' && s.paymentMode !== 'WALLET') {
      const c = await prisma.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { code: true, walletEnabled: true } });
      if (!c.walletEnabled) throw new BadRequestError(`Wallet is not switched on for ${c.code}`);
    }
    const updated = await prisma.$transaction(async (tx) => {
      if (input.boxes) await tx.shipmentBox.deleteMany({ where: { shipmentId: id } });
      if (input.items) await tx.shipmentItem.deleteMany({ where: { shipmentId: id } });
      if (header.materials) {
        await moveStock(tx, s.customerId, ((s.materials ?? []) as Material[]), 1);
        header.materials = await moveStock(tx, s.customerId, header.materials as Material[], -1);
      }
      const u = await tx.shipment.update({
        where: { id },
        data: {
          awbNo,
          serviceId,
          hubId: input.hubId,
          docType: input.docType,
          referenceNo: input.referenceNo,
          shipper: toJson(input.shipper),
          consignee: toJson(input.consignee),
          destCountry: consignee.country,
          destCity: consignee.city,
          destPincode: consignee.pincode,
          pieces,
          declaredValue: exp ? exp.declared : input.declaredValue,
          csbForm: exp?.csbForm,
          currency: input.currency,
          contents: input.contents,
          paymentMode: input.paymentMode,
          ...header,
          materials: toJson(header.materials),
          ...priced.data,
          expectedDeliveryAt,
          tatDays,
          boxes: input.boxes ? { create: input.boxes } : undefined,
          items: input.items ? { create: input.items } : undefined,
        },
      });
      await settleShipment(tx, id, user.id, hasPermission(user.permissions, 'accounts:credit_override'));
      return u;
    });
    const lines = (rows: Record<string, unknown>[]) => rows.map((r) => Object.entries(r).filter(([k, v]) => !/^(id|shipmentId|createdAt|updatedAt)$/.test(k) && v !== null && v !== '').map(([k, v]) => `${k}=${String(v)}`).join(' ')).join('\n');
    const fresh = await prisma.shipment.findUniqueOrThrow({ where: { id }, include: { boxes: true, items: true } });
    const { boxes: oldBoxes, items: oldItems, ...oldRow } = s;
    const { boxes: newBoxes, items: newItems, ...newRow } = fresh;
    const changes = diff({ ...oldRow, boxes: lines(oldBoxes), items: lines(oldItems) }, { ...newRow, boxes: lines(newBoxes), items: lines(newItems) });
    await audit(prisma, user.id, 'shipment', id, 'update', {
      changes,
      ...input,
      // Before / after, for the grand total history and weight history reports.
      _before: { taxableAmount: s.taxableAmount, freight: s.freight, actualWeight: s.actualWeight, volumetricWeight: s.volumetricWeight, chargeableWeight: s.chargeableWeight },
      _after: { taxableAmount: updated.taxableAmount, freight: updated.freight, actualWeight: updated.actualWeight, volumetricWeight: updated.volumetricWeight, chargeableWeight: updated.chargeableWeight },
    });
    return this.get(updated.id, user);
  }

  async inScan(idOrAwb: string, weight: number | undefined, user: AuthUser) {
    const s = await prisma.shipment.findFirst({ where: { OR: [{ id: idOrAwb }, { awbNo: idOrAwb.toUpperCase() }] } });
    if (!s) throw new NotFoundError('Shipment not found');
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    if (s.inScannedAt) throw new BadRequestError(`Already in-scanned at ${s.inScannedAt.toISOString()}`);
    // Customer switch "Check credit limit while in-scan": over the limit, the hub cannot receive it.
    const c = await prisma.customer.findUniqueOrThrow({ where: { id: s.customerId }, select: { code: true, creditLimit: true, settings: true } });
    if (switchOn(c.settings, 'check_credit_limit_while_inscan') && s.paymentMode === 'CREDIT' && D(c.creditLimit as any).gt(0) && !hasPermission(user.permissions, 'accounts:credit_override')) {
      const { exposure } = await customerExposure(prisma, s.customerId);
      if (exposure.gt(c.creditLimit as any)) throw new BadRequestError(`Credit limit crossed for ${c.code} (limit ${money(D(c.creditLimit as any))}, outstanding + unbilled ${money(exposure)}). In-scan after payment or a higher limit.`);
    }
    await prisma.shipment.update({
      where: { id: s.id },
      data: {
        status: ['BOOKED', 'PICKED_UP'].includes(s.status) ? 'IN_SCANNED' : undefined,
        inScannedAt: new Date(),
        inScanWeight: weight,
        events: { create: { code: 'IN_SCANNED', description: 'Received at hub', eventAt: new Date(), source: 'SYSTEM', createdById: user.id } },
      },
    });
    // A heavier scale weight re-rates the shipment (until it is invoiced).
    if (weight && D(weight).gt(s.actualWeight) && !s.invoiceId) {
      await this.update(s.id, { actualWeight: weight }, { ...user, permissions: [...user.permissions, 'awb.weight:edit_after_inscan', 'awb:unlock'] });
    }
    return this.get(s.id, user);
  }

  async bookWithCarrier(id: string, user: AuthUser) {
    const s = await prisma.shipment.findUnique({
      where: { id },
      include: { service: { include: { vendor: true } }, boxes: true, items: true },
    });
    if (!s) throw new NotFoundError('Not Found');
    if (s.onHold) throw new BadRequestError(`AWB ${s.awbNo} is on hold: ${s.holdReason ?? ''}`);
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    if (s.forwardingNo) throw new BadRequestError(`Already booked with carrier: ${s.forwardingNo}`);

    const payload: CarrierShipment = {
      awbNo: s.awbNo,
      bookingDate: s.bookingDate,
      serviceCode: carriersService.apiCodeFor(s.service, s.docType, s.actualWeight.toNumber()),
      docType: s.docType === 'DOX' ? 'DOX' : 'NDOX',
      shipper: s.shipper as unknown as Address,
      consignee: s.consignee as unknown as Address,
      pieces: s.pieces,
      actualWeight: s.actualWeight.toNumber(),
      chargeableWeight: s.chargeableWeight.toNumber(),
      boxes: s.boxes.map((b) => ({ length: b.length.toNumber(), breadth: b.breadth.toNumber(), height: b.height.toNumber(), weight: b.weight.toNumber() })),
      items: s.items.map((i) => ({ description: i.description, hsCode: i.hsCode ?? undefined, quantity: i.quantity, unitValue: i.unitValue.toNumber() })),
      declaredValue: s.declaredValue.toNumber(),
      currency: s.currency,
      contents: s.contents ?? undefined,
      referenceNo: s.referenceNo ?? undefined,
    };
    const result = await carriersService.book(s.id, s.service, payload);
    const label = result.labels[0];
    await prisma.shipment.update({
      where: { id },
      data: {
        forwardingNo: result.forwardingNo,
        labelFormat: label?.format,
        labelData: label?.data,
        events: {
          create: { code: 'CARRIER_BOOKED', description: `Booked with ${s.service.vendor.name}`, eventAt: new Date(), source: 'SYSTEM', createdById: user.id },
        },
      },
    });
    await audit(prisma, user.id, 'shipment', id, 'carrier_book', { forwardingNo: result.forwardingNo });
    return this.get(id, user);
  }

  async setForwardingNo(id: string, forwardingNo: string, user: AuthUser) {
    const s = await prisma.shipment.findUnique({ where: { id } });
    if (!s) throw new NotFoundError('Not Found');
    await prisma.shipment.update({ where: { id }, data: { forwardingNo } });
    await audit(prisma, user.id, 'shipment', id, 'forwarding_no', { from: s.forwardingNo, to: forwardingNo });
    return this.get(id, user);
  }

  async label(id: string, user: AuthUser) {
    const s = await prisma.shipment.findFirst({ where: { AND: [{ OR: [{ id }, { awbNo: id.toUpperCase() }] }, this.hubScope(user)] } });
    if (!s || (user.customerId && s.customerId !== user.customerId)) throw new NotFoundError('Not Found');
    if (!s.labelData) throw new NotFoundError('No carrier label for this shipment');
    return { id: s.id, format: s.labelFormat ?? 'PDF', data: Buffer.from(s.labelData, 'base64'), awbNo: s.awbNo };
  }

  async cancel(id: string, reason: string, user: AuthUser) {
    const s = await prisma.shipment.findUnique({ where: { id } });
    if (!s) throw new NotFoundError('Not Found');
    if (s.status === 'CANCELLED') throw new BadRequestError('Already cancelled');
    if (s.invoiceId) throw new BadRequestError('Shipment is invoiced. Cancel the invoice first.');
    if (s.bagId || (await prisma.shipmentPart.count({ where: { shipmentId: s.id, bagId: { not: null } } }))) throw new BadRequestError('Remove the shipment from its bag first.');
    await prisma.$transaction(async (tx) => {
      await tx.shipment.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          onHold: false,
          cancelReason: reason,
          cancelledAt: new Date(),
          cancelledById: user.id,
          events: { create: { code: 'CANCELLED', description: `Cancelled: ${reason}`, eventAt: new Date(), source: 'MANUAL', createdById: user.id } },
        },
      });
      await settleShipment(tx, id, user.id); // wallet money back
      if (s.materials) await moveStock(tx, s.customerId, s.materials as Material[], 1); // stock back
    });
    await audit(prisma, user.id, 'shipment', id, 'cancel', { reason });
    return this.get(id, user);
  }
}

export const shipmentsService = new ShipmentsService();

/** JSON address / item copied back into a booking: drop nulls so optional fields stay optional. */
function stripNulls<T>(o: T): any {
  if (!o || typeof o !== 'object') return o;
  return Object.fromEntries(Object.entries(o as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined));
}

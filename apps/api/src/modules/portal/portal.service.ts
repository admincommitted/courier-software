/**
 * Customer portal API. Every route here is for a login tied to one customer
 * with the `portal:use` permission, and only ever reads or writes that customer's data.
 */
import { BadRequestError, ForbiddenError, NotFoundError } from '../../core/http';
import { prisma, toJson, type DbTx, type Prisma } from '../../lib/prisma';
import { istEndOpt, istStartOpt } from '../../utils/dates';
import { jsonNameContains } from '../../utils/db';
import { accountsService, invoiceOutstanding } from '../accounts/accounts.service';
import type { AuthUser } from '../auth/auth.types';
import type { TicketCreateBody, TicketListQuery } from '../crm/tickets/tickets.validation';
import { ticketsService } from '../crm/crm.service';
import { invoiceHtml, invoicesService } from '../invoices/invoices.service';
import { customerSection, switchOn } from '../masters/party-settings';
import { laneIssue } from '../masters/route-switches';
import { applies, swOn } from '../notifications/switch-map';
import { pickupsService } from '../pickups/pickups.service';
import { ratesService } from '../rates/rates.service';
import { shipmentsService } from '../shipments/shipments.service';
import { kycRequired } from './kyc';
import type { BookBody, LedgerQuery, PickupBody, PortalShipmentListQuery, QuoteBody, TicketBody } from './portal.validation';

/**
 * Portal label print: service / vendor switches "Hide label print option / label
 * PDF in portal" and the customer's "Hide label print" switch stop it; the customer
 * switch "Ignore all settings and allow customer to print label" wins over them.
 */
export async function portalLabelAllowed(db: Pick<DbTx, 'shipment'>, shipmentId: string) {
  const s = await db.shipment.findUniqueOrThrow({
    where: { id: shipmentId },
    select: { customer: { select: { settings: true } }, service: { select: { settings: true, vendor: { select: { settings: true } } } } },
  });
  if (switchOn(s.customer.settings, 'ignore_all_setting_and_allow_cust_to_print_label')) return true;
  const hidden = (st: unknown) => switchOn(st, 'hide_label_print_option_portal') || switchOn(st, 'hide_label_pdf_portal');
  return !(hidden(s.service.settings) || hidden(s.service.vendor.settings) || switchOn(s.customer.settings, 'hide_label_print_in_awb_entry'));
}

/** Shipment fields a customer may see (no purchase cost, vendor or carrier logs). */
const shipmentSelect = (showForwarding: boolean) =>
  ({
    id: true, awbNo: true, bookingDate: true, status: true, docType: true, referenceNo: true, shipper: true, consignee: true,
    originCountry: true, destCountry: true, destCity: true, pieces: true, actualWeight: true, volumetricWeight: true, chargeableWeight: true,
    declaredValue: true, currency: true, contents: true, paymentMode: true, freight: true, fuelSurcharge: true, otherCharges: true, taxableAmount: true,
    deliveredAt: true, receiverName: true, forwardingNo: showForwarding, labelFormat: true,
    service: { select: { code: true, name: true } },
    invoice: { select: { id: true, invoiceNo: true } },
  }) satisfies Prisma.ShipmentSelect;

const CHARGES = ['freight', 'fuelSurcharge', 'otherCharges', 'taxableAmount'] as const;
/**
 * Service switches on what a customer sees of an AWB: "Do not show billing history"
 * hides its charges, "Show service field in portal" off hides the service.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function portalView<T extends Record<string, any>>(row: T, serviceSettings: unknown): T {
  const out: Record<string, unknown> = { ...row };
  if (switchOn(serviceSettings, 'do_not_show_billing_history')) for (const k of CHARGES) if (k in out) out[k] = null;
  if (!applies(serviceSettings, 'show_service_field_from_portal')) out.service = null;
  return out as T;
}

type PortalCustomer = Awaited<ReturnType<PortalService['customer']>>;
type PortalSwitch = 'allowBooking' | 'allowPickupRequest' | 'allowSpotRate' | 'showInvoices';
type Address = { name?: string; phone?: string; line1?: string; line2?: string; city?: string; state?: string; pincode?: string };

/** Ticket fields the customer does not see (who in our team handles it is shown as a name only). */
function ticketForCustomer<T extends { assignedTo?: { name: string } | null; assignedToId?: string | null; createdById?: string | null }>(t: T) {
  const { assignedTo, assignedToId: _a, createdById: _c, ...rest } = t;
  return { ...rest, handledBy: assignedTo?.name ?? null };
}

export class PortalService {
  /** The signed-in portal user's customer; an inactive customer is refused. */
  async customer(user: AuthUser) {
    const c = await prisma.customer.findUnique({
      where: { id: user.customerId! },
      select: {
        id: true, code: true, name: true, contactPerson: true, email: true, phone: true, address: true, city: true, state: true, pincode: true, country: true,
        gstin: true, creditLimit: true, walletEnabled: true, walletBalance: true, walletLowAlert: true, settings: true, active: true,
      },
    });
    if (!c || !c.active) throw new ForbiddenError('Your account is inactive. Please contact us.');
    return c;
  }

  showForwarding(c: { settings: unknown }) {
    return customerSection(c.settings, 'portal').showForwardingNo;
  }

  /** Portal switches from the customer form (Portal tab). */
  async features(user: AuthUser) {
    return customerSection((await this.customer(user)).settings, 'portal');
  }

  /** Throws unless this portal switch is on for the customer. */
  private needOn(c: { settings: unknown }, k: PortalSwitch, what: string) {
    if (!customerSection(c.settings, 'portal')[k]) throw new ForbiddenError(`${what} is not open for your account. Please contact us.`);
  }

  async need(user: AuthUser, k: PortalSwitch, what: string) {
    this.needOn(await this.customer(user), k, what);
  }

  async shipment(user: AuthUser, idOrAwb: string) {
    const c = await this.customer(user);
    const s = await prisma.shipment.findFirst({
      where: { customerId: c.id, OR: [{ id: idOrAwb }, { awbNo: idOrAwb.toUpperCase() }] },
      select: {
        ...shipmentSelect(this.showForwarding(c)),
        boxes: { select: { length: true, breadth: true, height: true, weight: true } },
        items: { select: { description: true, hsCode: true, quantity: true, unitValue: true } },
        events: { orderBy: { eventAt: 'desc' }, select: { code: true, description: true, location: true, eventAt: true } },
        podPath: true,
        service: { select: { code: true, name: true, settings: true, vendor: { select: { settings: true } } } },
      },
    });
    if (!s) throw new NotFoundError('AWB not found');
    const {
      podPath,
      service: { settings: svSettings, vendor, ...svc },
      ...rest
    } = s;
    const view = portalView({ ...rest, service: svc as typeof svc | null }, svSettings);
    // Service / vendor switch "Hide API POD image from portal".
    const podHidden = switchOn(svSettings, 'hide_pod_image_from_portal') || switchOn(vendor.settings, 'hide_pod_image_from_portal');
    return { ...view, hasPod: !!podPath && !podHidden, labelAllowed: await portalLabelAllowed(prisma, s.id) };
  }

  async me(user: AuthUser) {
    const c = await this.customer(user);
    const [o, byStatus, openTickets, pendingPickups, allTime] = await Promise.all([
      accountsService.outstanding(c.id),
      prisma.shipment.groupBy({ by: ['status'], where: { customerId: c.id, bookingDate: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: true }),
      prisma.ticket.count({ where: { customerId: c.id, status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER'] } } }),
      prisma.pickupRequest.count({ where: { customerId: c.id, status: { in: ['PENDING', 'ASSIGNED'] } } }),
      // Customer switch "Enable total count report in dashboard": all-time totals by status.
      swOn(c.settings, 'enable_total_docket_report') ? prisma.shipment.groupBy({ by: ['status'], where: { customerId: c.id }, _count: true }) : null,
    ]);
    const row = o.rows[0];
    const { settings, active: _active, ...customer } = c;
    const p = customerSection(settings, 'portal');
    return {
      user: { name: user.name, email: user.email },
      customer,
      features: {
        allowBooking: p.allowBooking, allowPickupRequest: p.allowPickupRequest, allowSpotRate: p.allowSpotRate, showRates: p.showRates, showInvoices: p.showInvoices,
        dutyOption: switchOn(settings, 'show_duty_option_in_portal'),
      },
      // Switch "Show KYC page in customer portal after login": the portal opens the KYC page until it is submitted.
      kycRequired: kycRequired(settings),
      account: row ? { balance: row.balance, unbilled: row.unbilled, exposure: row.exposure, overLimit: row.overLimit, ageing: row.ageing } : null,
      last30: Object.fromEntries(byStatus.map((r) => [r.status, r._count])),
      totals: allTime ? Object.fromEntries(allTime.map((r) => [r.status, r._count])) : null,
      openTickets,
      pendingPickups,
    };
  }

  // ----- shipments -----

  /** Only services this customer has a sale rate for (own or general tariff). */
  private async servicesFor(c: { id: string; settings: unknown }) {
    const contracts = await prisma.rateContract.findMany({
      where: { kind: 'CUSTOMER', OR: [{ customerId: c.id }, { customerId: null }], service: { active: true } },
      select: { service: { select: { id: true, code: true, name: true, mode: true, settings: true } } },
      distinct: ['serviceId'],
    });
    const allowed = customerSection(c.settings, 'booking').allowedServiceIds;
    // ITD service switch "Hide service in portal"
    return contracts
      .map((r) => r.service)
      .filter((s) => (!allowed.length || allowed.includes(s.id)) && !switchOn(s.settings, 'hide_this_service_in_portal'));
  }

  async services(user: AuthUser) {
    return (await this.servicesFor(await this.customer(user)))
      .map(({ settings: _s, ...s }) => s)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  async quote(user: AuthUser, b: QuoteBody) {
    const c = await this.customer(user);
    // Lane switches: only services that run from the customer's country to the destination.
    const list = await this.servicesFor(c);
    const allowed = list.filter((s) => !laneIssue(s.settings, s.code, c.country || 'IN', b.destCountry)).map((s) => s.id);
    const serviceIds = b.serviceId ? allowed.filter((x) => x === b.serviceId) : allowed;
    const at = new Date();
    const showRates = customerSection(c.settings, 'portal').showRates;
    const quotes = await Promise.all(serviceIds.map((serviceId) => ratesService.quoteService({ ...b, customerId: c.id, serviceId, at })));
    return (
      quotes
        .filter((q) => q.sale)
        // With "show rates" off the customer still picks a service, but sees no prices.
        .map((q) => {
          const { contractId: _contractId, ...sale } = q.sale!;
          return { serviceId: q.serviceId, serviceCode: q.serviceCode, serviceName: q.serviceName, weights: q.weights, sale: showRates ? sale : null, order: sale.taxableAmount.toNumber() };
        })
        .sort((a, b) => a.order - b.order)
        .map(({ order: _order, ...q }) => q)
    );
  }

  async list(user: AuthUser, q: PortalShipmentListQuery) {
    const c = await this.customer(user);
    const where: Prisma.ShipmentWhereInput = {
      customerId: c.id,
      status: q.status ? { in: q.status.split(',') } : undefined,
      bookingDate: q.from || q.to ? { gte: istStartOpt(q.from), lte: istEndOpt(q.to) } : undefined,
      OR: q.q ? [{ awbNo: { contains: q.q } }, { referenceNo: { contains: q.q } }, ...(jsonNameContains('consignee', q.q) as Prisma.ShipmentWhereInput[])] : undefined,
    };
    const [items, total] = await Promise.all([
      prisma.shipment.findMany({
        where,
        orderBy: { bookingDate: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: { ...shipmentSelect(this.showForwarding(c)), service: { select: { code: true, name: true, settings: true } } },
      }),
      prisma.shipment.count({ where }),
    ]);
    return {
      items: items.map(({ service: { settings, ...service }, ...s }) => portalView({ ...s, service }, settings)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async book(user: AuthUser, input: BookBody) {
    const c = await this.customer(user);
    this.needOn(c, 'allowBooking', 'Online booking');
    if (kycRequired(c.settings)) throw new ForbiddenError('Please submit your KYC first (KYC page in the portal).');
    // Switch "Show duty option in portal": without it the customer cannot choose who pays duties.
    const b = input.incoterm && !switchOn(c.settings, 'show_duty_option_in_portal') ? { ...input, incoterm: undefined } : input;
    const s = await shipmentsService.create({ ...b, customerId: c.id, paymentMode: 'CREDIT', bookWithCarrier: false } as Parameters<typeof shipmentsService.create>[0], user);
    // the AWB stands even if the pickup cannot be raised
    if (!(b as { pickupRequestId?: string }).pickupRequestId) await this.autoPickup(s.id, c, user).catch(() => undefined);
    return this.shipment(user, s.id);
  }

  /** Hub for the customer's pickups: the one set on the customer (Portal tab) if active, else the first active hub. */
  private async pickupHub(c: { settings: unknown }) {
    const wanted = customerSection(c.settings, 'portal').pickupHubId ?? undefined;
    return (
      (wanted && (await prisma.hub.findFirst({ where: { id: wanted, active: true }, select: { id: true } }))) ||
      (await prisma.hub.findFirst({ where: { active: true }, orderBy: { code: 'asc' }, select: { id: true } }))
    );
  }

  /** Service switch "Pickup by default for all AWBs": a portal booking raises a pickup request from the shipper address. */
  private async autoPickup(shipmentId: string, c: PortalCustomer, user: AuthUser) {
    const s = await prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId }, select: { id: true, pieces: true, shipper: true, service: { select: { settings: true } } } });
    if (!switchOn(s.service.settings, 'by_default_pickup_for_all_awbs')) return;
    const hub = await this.pickupHub(c);
    const a = (s.shipper ?? {}) as Address;
    if (!hub || !a.line1 || !a.city || !a.phone) return;
    const p = await pickupsService.create(
      {
        customerId: c.id, hubId: hub.id, contactName: a.name || c.name, phone: a.phone, pickupDate: new Date(), pieces: s.pieces, priority: false,
        address: { line1: a.line1, line2: a.line2 || undefined, city: a.city, state: a.state || undefined, pincode: a.pincode || undefined },
      } as Parameters<typeof pickupsService.create>[0],
      user,
    );
    await prisma.shipment.update({ where: { id: s.id }, data: { pickupRequestId: p.id } });
  }

  /** The carrier label of the customer's AWB, when label print is allowed for it. */
  async label(user: AuthUser, awb: string) {
    const l = await shipmentsService.label(awb, user); // checks the customer
    if (!(await portalLabelAllowed(prisma, l.id))) throw new ForbiddenError('Label print is not available for this service. Please contact us for the label.');
    await prisma.auditLog.create({ data: { userId: user.id, entity: 'shipment', entityId: l.id, action: 'label_print', data: toJson({ kind: 'carrier', portal: true }) } });
    return { data: l.data, mime: l.format === 'PDF' ? 'application/pdf' : 'application/octet-stream', name: `${l.awbNo}.${l.format.toLowerCase()}` };
  }

  async cancel(user: AuthUser, awb: string) {
    const s = await this.shipment(user, awb);
    // Only before we have touched it.
    if (s.status !== 'BOOKED') throw new BadRequestError('This AWB is already being processed. Please raise a complaint to cancel it.');
    await shipmentsService.cancel(s.id, 'Cancelled by customer on portal', user);
    return this.shipment(user, s.id);
  }

  // ----- pickups -----

  pickupList(user: AuthUser) {
    return prisma.pickupRequest.findMany({
      where: { customerId: user.customerId! },
      orderBy: { pickupDate: 'desc' },
      take: 100,
      select: { id: true, pickupNo: true, pickupDate: true, timeSlot: true, status: true, contactName: true, phone: true, address: true, pieces: true, weight: true, remarks: true, statusReason: true },
    });
  }

  async pickup(user: AuthUser, b: PickupBody) {
    const c = await this.customer(user);
    this.needOn(c, 'allowPickupRequest', 'Pickup request');
    const hub = await this.pickupHub(c);
    if (!hub) throw new BadRequestError('Pickups are not available right now. Please call us.');
    return pickupsService.create({ ...b, customerId: c.id, hubId: hub.id, priority: false }, user);
  }

  // ----- billing -----

  async invoiceList(user: AuthUser) {
    await this.need(user, 'showInvoices', 'Invoices');
    const customerId = user.customerId!;
    const [outstanding, list] = await Promise.all([
      invoiceOutstanding(prisma, { customerId }),
      prisma.invoice.findMany({
        where: { customerId, status: 'FINAL' },
        orderBy: { invoiceDate: 'desc' },
        select: { id: true, invoiceNo: true, invoiceDate: true, periodFrom: true, periodTo: true, taxableAmount: true, total: true, _count: { select: { shipments: true } } },
      }),
    ]);
    // Open amount per invoice; fully paid invoices show 0.
    const open = new Map(outstanding.filter((o) => !o.outstanding.eq(0)).map((o) => [o.id, o.outstanding]));
    return list.map((i) => ({ ...i, outstanding: open.get(i.id) ?? 0 }));
  }

  /** Printable invoice (HTML) of one of the customer's final invoices. */
  async invoicePrint(user: AuthUser, id: string) {
    await this.need(user, 'showInvoices', 'Invoices');
    const inv = await invoicesService.get(id);
    if (inv.customerId !== user.customerId || inv.status !== 'FINAL') throw new NotFoundError('Invoice not found');
    return invoiceHtml(inv);
  }

  async ledger(user: AuthUser, q: LedgerQuery) {
    await this.need(user, 'showInvoices', 'Ledger');
    return accountsService.ledger(user.customerId!, q);
  }

  // ----- complaints -----

  async ticketList(user: AuthUser) {
    const list = await ticketsService.list({ mine: false, overdue: false, unassigned: false } as TicketListQuery, user);
    return list.map(ticketForCustomer);
  }

  createTicket(user: AuthUser, b: TicketBody) {
    const input: TicketCreateBody = {
      ...b, subType: null, description: b.description ?? null, contactName: b.contactName ?? user.name, contactPhone: b.contactPhone ?? null, contactEmail: user.email,
    };
    return ticketsService.create(input, user);
  }

  async ticketGet(user: AuthUser, id: string) {
    return ticketForCustomer(await ticketsService.get(id, user)); // scoped to the customer, internal notes removed
  }

  async ticketComment(user: AuthUser, id: string, body: string) {
    await ticketsService.comment(id, { body, internal: false }, user);
    return this.ticketGet(user, id);
  }
}

export const portalService = new PortalService();

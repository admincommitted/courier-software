import { BadRequestError, NotFoundError, ValidationError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { auditChange } from '../../../utils/audit';
import { fieldErrors, formatIssues } from '../../../utils/validators';
import type { AuthUser } from '../../auth/auth.types';
import { APPLIES_SWITCHES, SERVICE_APPLIES_SWITCHES, SWITCHES_REV, switchesRev, VENDOR_APPLIES_SWITCHES } from '../../notifications/switch-map';
import { CUSTOMER_SWITCHES, SERVICE_SWITCHES, type Switch, VENDOR_SWITCHES } from '../itd-switches';
import {
  CUSTOMER_SECTIONS, type CustomerSection, customerSection, type CustomerMainBody, serviceSettings, ServiceSettingsSchema, type ServiceSettings,
  VendorSettingsSchema, type VendorSettings,
} from '../party-settings';
import { switchStatus } from '../switch-status';

type Ids = (string | null | undefined)[];

/** Switches as the form shows them: never-saved and older saves show the "applicable" switches ticked, as they still work that way. */
function switchesForForm(settings: unknown) {
  const sw = customerSection(settings, 'switches') as Record<string, unknown>;
  if (switchesRev(settings) < SWITCHES_REV) for (const k of APPLIES_SWITCHES) sw[k] = true;
  return sw;
}

type CustomerRow = Awaited<ReturnType<typeof prisma.customer.findUniqueOrThrow>>;

/** The customer form as the web app reads it: columns, then one section per tab. */
function customerForm(c: CustomerRow) {
  const { settings: _s, ...basic } = c;
  return {
    customer: basic,
    main: { accountCode: c.accountCode, customerType: c.customerType, customerCategory: c.customerCategory, parentCustomerId: c.parentCustomerId, originHubId: c.originHubId, salesmanId: c.salesmanId, currency: c.currency },
    profile: customerSection(c.settings, 'profile'), booking: customerSection(c.settings, 'booking'), portal: customerSection(c.settings, 'portal'),
    switches: switchesForForm(c.settings), options: customerSection(c.settings, 'options'), schedules: customerSection(c.settings, 'schedules'),
  };
}

/** The big customer / service / vendor forms (settings JSON) and the switch catalogue. */
export class PartySettingsService {
  private async customer(id: string) {
    const c = await prisma.customer.findUnique({ where: { id } });
    if (!c) throw new NotFoundError('Customer not found');
    return c;
  }

  /** Every id must exist (staff users only); the first kind with an unknown id is reported. */
  private async checkIds(ids: { users?: Ids; hubs?: Ids; customers?: Ids; services?: Ids }) {
    const clean = (a?: Ids) => [...new Set((a ?? []).filter((x): x is string => !!x))];
    const [u, h, c, sv] = [clean(ids.users), clean(ids.hubs), clean(ids.customers), clean(ids.services)];
    const [nu, nh, nc, ns] = await Promise.all([
      u.length ? prisma.user.count({ where: { id: { in: u }, customerId: null } }) : 0,
      h.length ? prisma.hub.count({ where: { id: { in: h } } }) : 0,
      c.length ? prisma.customer.count({ where: { id: { in: c } } }) : 0,
      sv.length ? prisma.service.count({ where: { id: { in: sv } } }) : 0,
    ]);
    if (nu !== u.length) throw new BadRequestError('Unknown staff user');
    if (nh !== h.length) throw new BadRequestError('Unknown hub');
    if (nc !== c.length) throw new BadRequestError('Unknown customer');
    if (ns !== sv.length) throw new BadRequestError('Unknown service');
  }

  // ---------------------------------------------------------------- customer form

  async customerForm(id: string) {
    return customerForm(await this.customer(id));
  }

  async saveCustomerMain(id: string, b: CustomerMainBody, u: AuthUser) {
    const before = await this.customer(id);
    if (b.parentCustomerId === id) throw new BadRequestError('A customer cannot be its own parent');
    await this.checkIds({ users: [b.salesmanId], hubs: [b.originHubId], customers: [b.parentCustomerId] });
    const after = await prisma.customer.update({ where: { id }, data: b });
    await auditChange(prisma, u.id, 'customer', id, before, b, 'form_main');
    return customerForm(after);
  }

  async saveCustomerSection(id: string, section: string, raw: unknown, u: AuthUser) {
    if (!(section in CUSTOMER_SECTIONS)) throw new NotFoundError('Unknown section');
    const parsed = CUSTOMER_SECTIONS[section as CustomerSection].safeParse(raw);
    if (!parsed.success) throw new ValidationError(parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = parsed.data as Record<string, any>;
    if (section === 'switches') b._rev = SWITCHES_REV;
    const bad = section === 'profile' ? formatIssues(b, { bankIfsc: 'ifsc', phone2: 'phone' }) : [];
    if (bad.length) throw fieldErrors(bad);
    if (section === 'profile') await this.checkIds({ users: [b.salesman2Id, b.salesman3Id, b.csPersonId, b.billingPersonId] });
    if (section === 'booking') await this.checkIds({ services: [...b.allowedServiceIds, b.defaultServiceId] });
    if (section === 'portal') await this.checkIds({ hubs: [b.pickupHubId] });
    if (section === 'options' && b.pickupVendorId && !(await prisma.vendor.count({ where: { id: b.pickupVendorId } }))) throw new BadRequestError('Unknown vendor');
    const c = await this.customer(id);
    const old = (c.settings as Record<string, unknown>) ?? {};
    const next: Record<string, unknown> = { ...old, [section]: b };
    // keep the older top-level keys in step for code that still reads them
    if (section === 'portal') {
      next.showForwardingNo = b.showForwardingNo;
      next.pickupHubId = b.pickupHubId ?? undefined;
    }
    if (section === 'profile') next.billingEmail = b.billingEmail ?? undefined;
    const after = await prisma.customer.update({ where: { id }, data: { settings: toJson(next) } });
    await auditChange(prisma, u.id, 'customer', id, { [section]: old[section] ?? {} }, { [section]: b }, `form_${section}`);
    return customerForm(after);
  }

  /** Switch lists for the web forms, each with what it does today (null = stored only). */
  switchCatalog() {
    const g = (kind: 'customer' | 'service' | 'vendor', l: readonly Switch[]) => l.map(([group, key, label]) => ({ group, key, label, does: switchStatus(kind, key) }));
    return { customer: g('customer', CUSTOMER_SWITCHES), service: g('service', SERVICE_SWITCHES), vendor: g('vendor', VENDOR_SWITCHES) };
  }

  // ---------------------------------------------------------------- service settings

  async serviceSettings(id: string): Promise<ServiceSettings> {
    const x = await prisma.service.findUnique({ where: { id }, select: { settings: true } });
    if (!x) throw new NotFoundError('Service not found');
    const st = serviceSettings(x.settings);
    // Older saves: the "applicable / show" switches still work as on, so the form shows them ticked.
    if (switchesRev(x.settings) < SWITCHES_REV) for (const k of SERVICE_APPLIES_SWITCHES) (st.switches as Record<string, boolean>)[k] = true;
    return st;
  }

  /** `raw` is the body as sent: a save without `switches` keeps them (they have their own screen). */
  async saveServiceSettings(id: string, b: ServiceSettings, raw: unknown, u: AuthUser) {
    const old = await this.serviceSettings(id);
    if (!raw || typeof raw !== 'object' || !('switches' in raw)) b.switches = old.switches;
    if (b.minActualWtPerAwb && b.maxActualWtPerAwb && b.minActualWtPerAwb > b.maxActualWtPerAwb) throw new BadRequestError('Min actual weight is above max');
    if (b.minChargeableWtPerAwb && b.maxChargeableWtPerAwb && b.minChargeableWtPerAwb > b.maxChargeableWtPerAwb) throw new BadRequestError('Min chargeable weight is above max');
    await this.checkIds({ hubs: [b.hubId], users: [b.csPersonId, b.billingPersonId] });
    await prisma.service.update({ where: { id }, data: { settings: toJson(b) } });
    await auditChange(prisma, u.id, 'service', id, { settings: old }, { settings: b }, 'settings');
    return b;
  }

  async saveServiceSwitches(id: string, raw: unknown, u: AuthUser) {
    const old = await this.serviceSettings(id);
    const sw = ServiceSettingsSchema.shape.switches.parse(raw ?? {});
    sw._rev = SWITCHES_REV;
    const next = { ...old, switches: sw };
    await prisma.service.update({ where: { id }, data: { settings: toJson(next) } });
    await auditChange(prisma, u.id, 'service', id, { switches: old.switches }, { switches: sw }, 'switches');
    return next;
  }

  // ---------------------------------------------------------------- vendor settings

  async vendorSettings(id: string): Promise<VendorSettings> {
    const x = await prisma.vendor.findUnique({ where: { id }, select: { settings: true } });
    if (!x) throw new NotFoundError('Vendor not found');
    const r = VendorSettingsSchema.safeParse(x.settings ?? {});
    const st = r.success ? r.data : VendorSettingsSchema.parse({});
    // Older / never-saved vendors: "GST applicable" still applies, so the form shows it ticked.
    if (switchesRev(x.settings) < SWITCHES_REV) for (const k of VENDOR_APPLIES_SWITCHES) (st.switches as Record<string, boolean>)[k] = true;
    return st;
  }

  async saveVendorSettings(id: string, b: VendorSettings, raw: unknown, u: AuthUser) {
    const bad = formatIssues(b as Record<string, unknown>, { gstNo: 'gstin', bankIfsc: 'ifsc', phone: 'phone' });
    if (bad.length) throw fieldErrors(bad);
    const old = await this.vendorSettings(id);
    if (!raw || typeof raw !== 'object' || !('switches' in raw)) b.switches = old.switches;
    await this.checkIds({ hubs: [b.destinationHubId] });
    await prisma.vendor.update({ where: { id }, data: { settings: toJson(b) } });
    await auditChange(prisma, u.id, 'vendor', id, { settings: old }, { settings: b }, 'settings');
    return b;
  }

  async saveVendorSwitches(id: string, raw: unknown, u: AuthUser) {
    const old = await this.vendorSettings(id);
    const sw = VendorSettingsSchema.shape.switches.parse(raw ?? {});
    sw._rev = SWITCHES_REV;
    const next = { ...old, switches: sw };
    await prisma.vendor.update({ where: { id }, data: { settings: toJson(next) } });
    await auditChange(prisma, u.id, 'vendor', id, { switches: old.switches }, { switches: sw }, 'switches');
    return next;
  }
}

export const partySettingsService = new PartySettingsService();

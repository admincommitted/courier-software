import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma, toJson } from '../../lib/prisma';
import { audit, auditChange, auditDelete, plain } from '../../utils/audit';
import { pageArgs } from '../../utils/pagination';
import { fieldErrors, pincodeIssue } from '../../utils/validators';
import type { AuthUser } from '../auth/auth.types';
import type {
  CompanyBody, CustomerBody, CustomerListQuery, FuelBody, HubBody, SeriesBody, ServiceBody, UpdateCompanyBody, UpdateCustomerBody, UpdateHubBody,
  UpdateSeriesBody, UpdateServiceBody, UpdateVendorBody, UpdateZoneBody, VendorBody, ZoneBody,
} from './masters.validation';

/** Update a row and keep the old -> new value of every changed field in the audit log. */
async function trackedUpdate<T extends Record<string, unknown>>(u: AuthUser, entity: string, id: string, find: () => Promise<unknown>, update: () => Promise<T>, b: Record<string, unknown>) {
  const before = await find();
  if (!before) throw new NotFoundError('Not Found');
  const after = await update();
  const touched = Object.fromEntries(Object.keys(b).filter((k) => k in after).map((k) => [k, after[k]]));
  await auditChange(prisma, u.id, entity, id, before, touched);
  return after;
}

const created = (u: AuthUser, entity: string, row: { id: string }) => audit(prisma, u.id, entity, row.id, 'create', { created: plain(row) });

/** OR of `contains` over the given text columns (SQL Server compares text without case). */
function textFilter(q: string | undefined, fields: string[]) {
  if (!q) return {};
  return { OR: fields.map((f) => ({ [f]: { contains: q } })) };
}

const activeFilter = (a?: string) => (a === undefined ? {} : { active: a === 'true' });

type ZoneWithCountries = { code: string; name: string; countries: { countryCode: string }[] };
const zoneShape = (z: ZoneWithCountries) => ({ code: z.code, name: z.name, countries: z.countries.map((c) => c.countryCode).sort().join(',') });

/** Companies (with invoice series), hubs, customers, vendors (with fuel surcharge), services and zones. */
export class MastersService {
  // ---------------------------------------------------------------- companies

  listCompanies() {
    return prisma.company.findMany({ orderBy: { code: 'asc' }, include: { series: true } });
  }

  async createCompany(b: CompanyBody, u: AuthUser) {
    const row = await prisma.company.create({ data: b });
    await created(u, 'company', row);
    return row;
  }

  updateCompany(id: string, b: UpdateCompanyBody, u: AuthUser) {
    return trackedUpdate(u, 'company', id, () => prisma.company.findUnique({ where: { id } }), () => prisma.company.update({ where: { id }, data: b }), b);
  }

  async addSeries(companyId: string, b: SeriesBody, u: AuthUser) {
    const row = await prisma.invoiceSeries.create({ data: { companyId, nextNo: 1, width: 5, ...b } });
    await audit(prisma, u.id, 'invoice_series', row.id, 'create', b);
    return row;
  }

  /** Change a range. The next number can only move forward, so no invoice number is used twice. */
  async updateSeries(companyId: string, sid: string, b: UpdateSeriesBody, u: AuthUser) {
    const cur = await prisma.invoiceSeries.findFirst({ where: { id: sid, companyId } });
    if (!cur) throw new NotFoundError('Invoice range not found');
    if (b.nextNo !== undefined && b.nextNo < cur.nextNo) throw new BadRequestError(`Next number cannot go back below ${cur.nextNo}`);
    const used = cur.nextNo > 1 || (await prisma.invoice.count({ where: { companyId, invoiceNo: { startsWith: cur.prefix } } })) > 0;
    const layoutChanged =
      (b.prefix !== undefined && b.prefix !== cur.prefix) || (b.suffix !== undefined && b.suffix !== cur.suffix) || (b.width !== undefined && b.width !== cur.width);
    if (used && layoutChanged) {
      throw new BadRequestError('Prefix, suffix and width cannot change after invoices are made from this range. Add a new range instead.');
    }
    const row = await prisma.invoiceSeries.update({ where: { id: sid }, data: b });
    await auditChange(prisma, u.id, 'invoice_series', sid, cur, Object.fromEntries(Object.keys(b).map((k) => [k, (row as Record<string, unknown>)[k]])));
    return row;
  }

  // ---------------------------------------------------------------- hubs

  listHubs() {
    return prisma.hub.findMany({ orderBy: { code: 'asc' } });
  }

  async createHub(b: HubBody, u: AuthUser) {
    const row = await prisma.hub.create({ data: b });
    await created(u, 'hub', row);
    return row;
  }

  updateHub(id: string, b: UpdateHubBody, u: AuthUser) {
    return trackedUpdate(u, 'hub', id, () => prisma.hub.findUnique({ where: { id } }), () => prisma.hub.update({ where: { id }, data: b }), b);
  }

  // ---------------------------------------------------------------- customers

  async listCustomers(q: CustomerListQuery) {
    const where = {
      ...textFilter(q.q, ['code', 'name', 'gstin', 'email', 'accountCode', 'phone']),
      ...activeFilter(q.active),
      customerType: q.customerType || undefined,
      salesmanId: q.salesmanId || undefined,
      parentCustomerId: q.parentCustomerId || undefined,
      originHubId: q.originHubId || undefined,
      accountCode: q.accountCode || undefined,
    } as Prisma.CustomerWhereInput;
    const [total, items] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({ where, orderBy: { name: 'asc' }, ...pageArgs(q) }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items };
  }

  async getCustomer(id: string) {
    const c = await prisma.customer.findUnique({ where: { id }, include: { billingCompany: true } });
    if (!c) throw new NotFoundError('Not Found');
    return c;
  }

  async createCustomer(b: CustomerBody, u: AuthUser) {
    const pin = pincodeIssue(b.country ?? 'IN', b.pincode);
    if (pin) throw fieldErrors([{ path: 'pincode', message: pin }]);
    const c = await prisma.customer.create({ data: { ...b, settings: toJson(b.settings) } });
    await created(u, 'customer', c);
    return c;
  }

  async updateCustomer(id: string, b: UpdateCustomerBody, u: AuthUser) {
    // one read serves the pincode check, the KYC merge and the audit "before"
    const needCurrent = !!(b.pincode || b.country || b.settings);
    const cur = needCurrent ? await prisma.customer.findUnique({ where: { id } }) : undefined;
    if (b.pincode || b.country) {
      const pin = pincodeIssue(b.country ?? cur?.country ?? 'IN', b.pincode ?? cur?.pincode);
      if (pin) throw fieldErrors([{ path: 'pincode', message: pin }]);
    }
    let settings: Record<string, unknown> | undefined;
    if (b.settings) {
      // KYC from the portal lives in settings.kyc and is changed only by its own routes.
      const kyc = (cur?.settings as { kyc?: unknown } | null)?.kyc;
      settings = { ...b.settings, kyc };
      if (kyc === undefined) delete settings.kyc;
    }
    const body = settings ? { ...b, settings } : b;
    return trackedUpdate(
      u, 'customer', id,
      () => (cur !== undefined ? Promise.resolve(cur) : prisma.customer.findUnique({ where: { id } })),
      () => prisma.customer.update({ where: { id }, data: { ...b, settings: toJson(settings) } }),
      body,
    );
  }

  // ---------------------------------------------------------------- vendors

  listVendors() {
    return prisma.vendor.findMany({ orderBy: { code: 'asc' }, include: { services: true } });
  }

  async createVendor(b: VendorBody, u: AuthUser) {
    const row = await prisma.vendor.create({ data: b });
    await created(u, 'vendor', row);
    return row;
  }

  updateVendor(id: string, b: UpdateVendorBody, u: AuthUser) {
    return trackedUpdate(u, 'vendor', id, () => prisma.vendor.findUnique({ where: { id } }), () => prisma.vendor.update({ where: { id }, data: b }), b);
  }

  fuel(vendorId: string) {
    return prisma.fuelSurcharge.findMany({ where: { vendorId }, orderBy: { effectiveFrom: 'desc' } });
  }

  addFuel(b: FuelBody) {
    return prisma.fuelSurcharge.create({ data: b });
  }

  // ---------------------------------------------------------------- services

  listServices() {
    return prisma.service.findMany({ orderBy: { code: 'asc' }, include: { vendor: true } });
  }

  async createService(b: ServiceBody, u: AuthUser) {
    const row = await prisma.service.create({ data: b });
    await created(u, 'service', row);
    return row;
  }

  updateService(id: string, b: UpdateServiceBody, u: AuthUser) {
    return trackedUpdate(u, 'service', id, () => prisma.service.findUnique({ where: { id } }), () => prisma.service.update({ where: { id }, data: b }), b);
  }

  // ---------------------------------------------------------------- zones

  listZones() {
    return prisma.zone.findMany({ orderBy: { code: 'asc' }, include: { countries: true } });
  }

  async createZone(b: ZoneBody, u: AuthUser) {
    const row = await prisma.zone.create({
      data: { code: b.code, name: b.name, countries: { create: b.countries.map((countryCode) => ({ countryCode })) } },
      include: { countries: true },
    });
    await audit(prisma, u.id, 'zone', row.id, 'create', { created: { code: row.code, name: row.name, countries: b.countries } });
    return row;
  }

  async updateZone(id: string, b: UpdateZoneBody, u: AuthUser) {
    const old = await prisma.zone.findUnique({ where: { id }, include: { countries: true } });
    if (!old) throw new NotFoundError('Not Found');
    const row = await prisma.$transaction(async (tx) => {
      if (b.countries) {
        await tx.zoneCountry.deleteMany({ where: { zoneId: id } });
        await tx.zoneCountry.createMany({ data: b.countries.map((countryCode) => ({ zoneId: id, countryCode })) });
      }
      return tx.zone.update({ where: { id }, data: { code: b.code, name: b.name }, include: { countries: true } });
    });
    await auditChange(prisma, u.id, 'zone', id, zoneShape(old), zoneShape(row));
    return row;
  }

  async removeZone(id: string, u: AuthUser) {
    const old = await prisma.zone.findUnique({ where: { id }, include: { countries: true } });
    if (!old) throw new NotFoundError('Not Found');
    const row = await prisma.zone.delete({ where: { id } });
    await auditDelete(prisma, u.id, 'zone', id, { code: old.code, name: old.name, countries: old.countries.map((c) => c.countryCode) });
    return row;
  }
}

export const mastersService = new MastersService();

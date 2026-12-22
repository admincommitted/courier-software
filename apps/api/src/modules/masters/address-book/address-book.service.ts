import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import { csvObjects } from '../../../utils/csv';
import { customerExposure } from '../../accounts/accounts.service';
import type { AuthUser } from '../../auth/auth.types';
import { billingSettings } from '../../billing/billing';
import { checkKyc } from '../../shipments/validation';
import { storageService } from '../../storage/storage.service';
import { pincodeBody, type EntryBody, type PincodeBody, type PincodeSearchQuery, type SearchQuery, type UpdateEntryBody } from './address-book.validation';

const yes = (v?: string) => /^(1|y|yes|true)$/i.test((v ?? '').trim());

/** KYC type + number: both or neither; the number is checked (and normalised) for its type. */
function kyc(b: { kycType?: string | null; kycNumber?: string | null }) {
  if (!b.kycType && !b.kycNumber) return { kycType: null, kycNumber: null };
  if (!b.kycType || !b.kycNumber) throw new BadRequestError('Give both KYC type and number');
  const r = checkKyc(b.kycType, b.kycNumber);
  if (!r.ok) throw new BadRequestError(r.error);
  return { kycType: b.kycType, kycNumber: r.value };
}

/** A portal login only sees its own customer. */
function own(u: AuthUser, customerId: string) {
  if (u.customerId && u.customerId !== customerId) throw new ForbiddenError('Forbidden');
}

const pincodeKey = (country: string, pincode: string) => `${country}\u0000${pincode}`;
/** SQL Server allows 2100 parameters per statement: keep IN lists and multi-row inserts well below. */
const CHUNK = 500;
const chunks = <T>(list: T[], size = CHUNK) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Saved shippers / consignees per customer (with KYC), the booking info box, and the pincode master. */
export class AddressBookService {
  /** Autosuggest for the booking form: matches code, name, company, phone or city; most used first. */
  list(customerId: string, q: SearchQuery, u: AuthUser) {
    own(u, customerId);
    const t = q.q;
    return prisma.addressBook.findMany({
      where: {
        customerId, kind: q.kind, active: true,
        OR: t ? ['code', 'name', 'company', 'phone', 'city'].map((f) => ({ [f]: { contains: t } })) : undefined,
      },
      orderBy: [{ useCount: 'desc' }, { name: 'asc' }],
      take: t ? 20 : 200,
    });
  }

  async create(customerId: string, b: EntryBody, u: AuthUser) {
    own(u, customerId);
    const taken = await prisma.addressBook.findUnique({ where: { customerId_kind_code: { customerId, kind: b.kind, code: b.code } }, select: { id: true } });
    if (taken) throw new BadRequestError(`Code ${b.code} is already used`);
    const r = await prisma.addressBook.create({ data: { ...b, email: b.email || null, customerId, ...kyc(b) } });
    await audit(prisma, u.id, 'addressBook', r.id, 'create');
    return r;
  }

  private async entry(id: string, u: AuthUser) {
    const e = await prisma.addressBook.findUnique({ where: { id } });
    if (!e) throw new NotFoundError('Not Found');
    own(u, e.customerId);
    return e;
  }

  async update(id: string, b: UpdateEntryBody, u: AuthUser) {
    const e = await this.entry(id, u);
    const k = b.kycType !== undefined || b.kycNumber !== undefined ? kyc({ kycType: b.kycType ?? e.kycType, kycNumber: b.kycNumber ?? e.kycNumber }) : {};
    const r = await prisma.addressBook.update({ where: { id }, data: { ...b, ...(b.email !== undefined ? { email: b.email || null } : {}), ...k } });
    await audit(prisma, u.id, 'addressBook', id, 'update', b);
    return r;
  }

  /** KYC document: PDF or JPEG only, up to 5 MB. */
  async saveKycFile(id: string, file: Buffer | undefined, u: AuthUser) {
    await this.entry(id, u);
    if (!file) throw new BadRequestError('Attach a file');
    const name = await storageService.save('kyc', file, ['pdf', 'jpg']);
    await audit(prisma, u.id, 'addressBook', id, 'kyc_file');
    return prisma.addressBook.update({ where: { id }, data: { kycFile: name } });
  }

  async readKycFile(id: string, u: AuthUser) {
    const e = await this.entry(id, u);
    if (!e.kycFile) throw new NotFoundError('No KYC file');
    return storageService.read(e.kycFile);
  }

  /** Info box on the booking form when a customer is picked (ITD shows the same). */
  async bookingInfo(id: string, u: AuthUser) {
    own(u, id);
    const now = new Date();
    // the customer and the lists below are independent reads: run them together
    const [c, contracts, rules, exposure] = await Promise.all([
      prisma.customer.findUnique({
        where: { id },
        select: {
          id: true, code: true, name: true, gstin: true, pan: true, iec: true, adCode: true, lutNo: true, lutValidTill: true, creditLimit: true, walletEnabled: true, walletBalance: true, settings: true,
          billingCompany: { select: { id: true, code: true, name: true } },
        },
      }),
      prisma.rateContract.findMany({
        where: { kind: 'CUSTOMER', customerId: id, active: true, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] },
        select: { id: true, name: true, service: { select: { code: true } }, destZone: { select: { name: true } }, fscPercent: true, effectiveTo: true },
        take: 50,
      }),
      prisma.weightRule.findMany({ where: { customerId: id, active: true }, select: { id: true, service: { select: { code: true } }, volumetricDivisor: true, halfWeight: true, minWeight: true } }),
      customerExposure(prisma, id),
    ]);
    if (!c) throw new NotFoundError('Not Found');
    const lutExpired = !!c.lutValidTill && c.lutValidTill < now;
    const { settings, ...rest } = c;
    return { ...rest, limitAction: billingSettings(settings).limitAction, lutExpired, contracts, weightRules: rules, outstanding: exposure.balance, unbilled: exposure.unbilled, exposure: exposure.exposure };
  }

  // ---------------------------------------------------------------- pincode master

  /** Booking form autofill: city, state, hub and ODA flag of a pincode. */
  async lookupPincode(country: string, pincode: string) {
    const p = await prisma.pincode.findUnique({ where: { country_pincode: { country: country.toUpperCase(), pincode: pincode.trim().toUpperCase() } } });
    return p ?? { found: false };
  }

  searchPincodes(q: PincodeSearchQuery) {
    return prisma.pincode.findMany({
      where: {
        oda: q.oda ? q.oda === 'true' : undefined,
        OR: q.q ? [{ pincode: { startsWith: q.q.toUpperCase() } }, { city: { contains: q.q } }] : undefined,
      },
      orderBy: [{ country: 'asc' }, { pincode: 'asc' }],
      take: 200,
    });
  }

  async upsertPincode(b: PincodeBody, u: AuthUser) {
    const { country, pincode, ...rest } = b;
    const r = await prisma.pincode.upsert({ where: { country_pincode: { country, pincode } }, create: b, update: rest });
    await audit(prisma, u.id, 'pincode', r.id, 'upsert', b);
    return r;
  }

  /** CSV: pincode, city, state, hub, oda (yes/no), serviceable (yes/no), country (default IN), code, district, branding pickup / delivery (yes/no), zones. */
  async importPincodes(csv: string, u: AuthUser) {
    const rows = csvObjects(csv);
    const errors: { row: number; error: string }[] = [];
    // valid rows by country + pincode; a pincode given twice keeps its last row (as saving row by row did)
    const valid = new Map<string, PincodeBody>();
    let saved = 0;
    for (const [i, r] of rows.entries()) {
      const parsed = pincodeBody.safeParse({
        country: r.country || 'IN', pincode: r.pincode ?? r.pin ?? '', city: r.city ?? '', state: r.state || null, hubCode: r.hub || r.hubcode || null,
        oda: yes(r.oda), serviceable: r.serviceable === undefined || r.serviceable === '' ? true : yes(r.serviceable),
        code: r.code || null, district: r.district || null, brandingPickup: yes(r.brandingpickup ?? r.branding_pickup), brandingDelivery: yes(r.brandingdelivery ?? r.branding_delivery),
        zoneCodes: r.zones || r.zone || null,
      });
      if (!parsed.success) {
        errors.push({ row: i + 2, error: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
        continue;
      }
      valid.set(pincodeKey(parsed.data.country, parsed.data.pincode), parsed.data);
      saved++;
    }
    await this.savePincodes([...valid.values()]);
    await audit(prisma, u.id, 'pincode', 'bulk', 'import', { rows: rows.length, saved });
    return { rows: rows.length, saved, errors: errors.slice(0, 200) };
  }

  /** Inserts new pincodes in batches and updates the ones that exist (instead of one upsert per row). */
  private async savePincodes(list: PincodeBody[]) {
    if (!list.length) return;
    const existing = new Set<string>();
    const byCountry = new Map<string, string[]>();
    for (const p of list) byCountry.set(p.country, [...(byCountry.get(p.country) ?? []), p.pincode]);
    for (const [country, pins] of byCountry) {
      for (const part of chunks(pins)) {
        const found = await prisma.pincode.findMany({ where: { country, pincode: { in: part } }, select: { country: true, pincode: true } });
        for (const f of found) existing.add(pincodeKey(f.country, f.pincode));
      }
    }
    const fresh = list.filter((p) => !existing.has(pincodeKey(p.country, p.pincode)));
    for (const part of chunks(fresh, 100)) await prisma.pincode.createMany({ data: part });
    for (const p of list) {
      if (!existing.has(pincodeKey(p.country, p.pincode))) continue;
      const { country, pincode, ...rest } = p;
      await prisma.pincode.update({ where: { country_pincode: { country, pincode } }, data: rest });
    }
  }
}

export const addressBookService = new AddressBookService();

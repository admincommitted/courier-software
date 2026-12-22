import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma } from '../../lib/prisma';
import { audit, auditChange } from '../../utils/audit';
import { istDay, istEnd, istStart } from '../../utils/dates';
import { D, Decimal, money } from '../../utils/money';
import type { AuthUser } from '../auth/auth.types';
import { hasPermission } from '../auth/permissions';
import { switchOn } from '../masters/party-settings';
import { laneIssue } from '../masters/route-switches';
import { RuleContext, rulesService } from '../masters/rules';
import { applies } from '../notifications/switch-map';
import { billingSwitches, changesWeights, originZoneByFor, SideRules, splitCodes, ZoneBy, zoneByFor } from './billing-switches';
import { Box, computeRate, computeWeights, RateError, RateResult, WeightResult } from './rate-engine';
import type { ContractBody, ContractListQuery, FscBody, FscListQuery, QuoteBody, VendorCompareBody, WeightOverride } from './rates.validation';

export type { WeightOverride } from './rates.validation';

export interface ServiceQuote {
  weightRuleId?: string | null;
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  weights: WeightResult;
  sale: (RateResult & { contractId: string }) | null;
  purchase: (RateResult & { contractId: string }) | null;
  /** Vendor whose purchase rate was used (vendor mapping may change it). */
  vendorId?: string;
  error?: string;
}

export interface ContractScope {
  productCode?: string | null;
  originHubId?: string | null;
  originCountry?: string | null;
  originState?: string | null;
  originPincode?: string | null;
  destState?: string | null;
  destCity?: string | null;
  destPincode?: string | null;
}
type Scoped = {
  productCode: string | null; originHubId: string | null; originZoneId: string | null; originStates: string | null;
  destStates: string | null; destCities: string | null; destPincodes: string | null; effectiveFrom: Date;
};
const csvList = (v: string | null) => (v ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);

/** Pure: the contract whose scope fits the AWB, most specific first (newest on a tie). Unscoped contracts always fit. */
export function bestContract<T extends Scoped>(rows: T[], s: ContractScope, originZoneIds: string[] = []): T | null {
  let top: { c: T; score: number } | null = null;
  for (const c of rows) {
    let score = 0;
    let ok = true;
    const one = (want: string | null, have: string | null | undefined) => {
      if (!want) return;
      score++;
      if (want.toUpperCase() !== String(have ?? '').toUpperCase()) ok = false;
    };
    const list = (want: string | null, have: string | null | undefined) => {
      const l = csvList(want);
      if (!l.length) return;
      score++;
      if (!have || !l.includes(have.trim().toUpperCase())) ok = false;
    };
    one(c.productCode, s.productCode);
    one(c.originHubId, s.originHubId);
    if (c.originZoneId) { score++; if (!originZoneIds.includes(c.originZoneId)) ok = false; }
    list(c.originStates, s.originState);
    list(c.destStates, s.destState);
    list(c.destCities, s.destCity);
    list(c.destPincodes, s.destPincode);
    if (!ok) continue;
    if (!top || score > top.score) top = { c, score };
  }
  return top?.c ?? null;
}

/** A contract as one flat record for the history: slab and charge rows become short text lines. */
function contractShape(c: (Record<string, unknown> & { slabs: Record<string, unknown>[]; charges: Record<string, unknown>[] }) | null) {
  if (!c) return {};
  const { slabs, charges, id: _id, createdAt: _c, updatedAt: _u, ...rest } = c;
  const line = (r: Record<string, unknown>) => Object.entries(r).filter(([k, v]) => !/^(id|contractId|createdAt|updatedAt)$/.test(k) && v !== null && v !== '').map(([k, v]) => `${k}=${String(v)}`).join(' ');
  return { ...rest, slabs: slabs.map(line).sort().join('\n'), charges: charges.map(line).sort().join('\n') };
}

const contractInclude = { slabs: true, charges: true } as const;

export class RatesService {
  async vendorFsc(vendorId: string, at: Date) {
    const f = await prisma.fuelSurcharge.findFirst({
      where: { vendorId, effectiveFrom: { lte: at } },
      orderBy: { effectiveFrom: 'desc' },
      select: { percent: true },
    });
    return f?.percent ?? 0;
  }

  /**
   * FSC master (ITD "FSC"): the most specific active rule in force on the date.
   * Customer beats service beats vendor; a rule with none of them is the general one.
   */
  async fscRule(side: 'SALES' | 'PURCHASE', m: { customerId?: string | null; serviceId?: string | null; vendorId?: string | null; at: Date }) {
    const either = (k: 'customerId' | 'serviceId' | 'vendorId', v?: string | null) => ({ OR: [{ [k]: null }, ...(v ? [{ [k]: v }] : [])] });
    const rules = await prisma.fscRule.findMany({
      where: {
        // Dates are Indian calendar days: a rule from 21 Dec applies all of 21 Dec IST.
        side, active: true, effectiveFrom: { lte: m.at > istDay(m.at) ? m.at : istDay(m.at) },
        AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: istDay(m.at) } }] }, either('customerId', side === 'SALES' ? m.customerId : null), either('serviceId', m.serviceId), either('vendorId', m.vendorId)],
      },
    });
    const score = (r: { customerId: string | null; serviceId: string | null; vendorId: string | null }) => (r.customerId ? 4 : 0) + (r.serviceId ? 2 : 0) + (r.vendorId ? 1 : 0);
    return rules.sort((a, b) => score(b) - score(a) || b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0] ?? null;
  }

  /**
   * FSC % for one side. Order: a customer's own contract FSC (or the vendor
   * contract's for purchase) > FSC master > the general tariff's FSC > vendor fuel table.
   */
  async fscPercent(side: 'SALES' | 'PURCHASE', contract: { customerId?: string | null; fscPercent: unknown }, m: { customerId?: string; serviceId: string; vendorId: string; at: Date }) {
    const own = contract.fscPercent != null && (side === 'PURCHASE' || !!contract.customerId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (own) return D(contract.fscPercent as any);
    const rule = await this.fscRule(side, m);
    if (rule) return D(rule.percent);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (contract.fscPercent != null) return D(contract.fscPercent as any);
    return D(await this.vendorFsc(m.vendorId, m.at));
  }

  /** Every vendor's purchase rate side by side for one destination and weight. */
  async vendorCompare(b: VendorCompareBody) {
    const at = b.date ?? new Date();
    const zones = await prisma.zoneCountry.findMany({ where: { countryCode: b.destCountry }, select: { zoneId: true } });
    if (!zones.length) return [];
    const contracts = await prisma.rateContract.findMany({
      where: {
        kind: 'VENDOR', active: true, serviceId: b.serviceId, vendorId: b.vendorId ?? { not: null }, destZoneId: { in: zones.map((z) => z.zoneId) },
        docType: { in: ['ALL', b.docType] }, effectiveFrom: { lte: at }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }],
        service: { active: true },
      },
      include: { slabs: true, charges: true, service: true, vendor: { select: { id: true, code: true, name: true } } },
      orderBy: { effectiveFrom: 'desc' },
    });
    // newest contract per service + vendor
    const seen = new Set<string>();
    const rows = [];
    for (const c of contracts) {
      const key = `${c.serviceId}:${c.vendorId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const weights = computeWeights({
        boxes: b.boxes, actualWeight: b.actualWeight, volumetricDivisor: c.service.volumetricDivisor, rounding: c.service.weightRounding,
        multiplier: 1, volDiscountPercent: 0, halfWeight: false, lineWise: false, consignerWeight: b.consignerWeight, addWeight: b.addWeight,
      });
      const base = { serviceId: c.serviceId, serviceCode: c.service.code, serviceName: c.service.name, vendor: c.vendor, contractId: c.id, chargeableWeight: weights.chargeableWeight };
      if (weights.chargeableWeight.lte(0)) return [];
      try {
        const fsc = await this.fscPercent('PURCHASE', c, { serviceId: c.serviceId, vendorId: c.vendorId!, at });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = computeRate({ ...(c as any), fscPercent: fsc }, weights, 0);
        rows.push({ ...base, freight: r.freight, fscPercent: r.fscPercent, fuelSurcharge: r.fuelSurcharge, otherCharges: r.otherCharges, total: r.taxableAmount, perKg: money(r.taxableAmount.div(weights.chargeableWeight)) });
      } catch (e) {
        if (e instanceof RateError) rows.push({ ...base, error: e.message });
        else throw e;
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return rows.sort((x: any, y: any) => (x.total?.toNumber() ?? Infinity) - (y.total?.toNumber() ?? Infinity));
  }

  /**
   * Picks the contract for a shipment. For sale rates a customer-specific
   * contract wins over the general tariff (customerId = null).
   */
  async findContract(
    kind: 'CUSTOMER' | 'VENDOR',
    opts: { customerId?: string; vendorId?: string; serviceId: string; destCountry: string; docType: string; at: Date; scope?: ContractScope; zoneBy?: ZoneBy; originZoneBy?: ZoneBy; zoneFromShipper?: boolean },
  ) {
    // Service switch "Zones from location master by shipper country": the rate zone is the shipper's country (import lanes).
    const [zones, originZones] = await Promise.all([
      opts.zoneFromShipper && opts.scope?.originCountry
        ? this.destZones('COUNTRY', opts.scope.originCountry.toUpperCase(), null, null)
        : this.destZones(opts.zoneBy ?? 'COUNTRY', opts.destCountry, opts.scope?.destState, opts.scope?.destPincode),
      opts.scope
        ? this.destZones(opts.originZoneBy ?? 'COUNTRY', (opts.scope.originCountry ?? 'IN').toUpperCase(), opts.scope.originState, opts.scope.originPincode).then((z) => z.map((x) => x.zoneId))
        : Promise.resolve([] as string[]),
    ]);
    if (!zones.length) return null;
    const base = {
      kind,
      active: true,
      serviceId: opts.serviceId,
      destZoneId: { in: zones.map((z) => z.zoneId) },
      docType: { in: ['ALL', opts.docType] },
      effectiveFrom: { lte: opts.at },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: opts.at } }],
    };
    const orderBy = { effectiveFrom: 'desc' } as const;
    const pick = async (where: Prisma.RateContractWhereInput) =>
      bestContract(await prisma.rateContract.findMany({ where, include: contractInclude, orderBy, take: 200 }), opts.scope ?? {}, originZones);
    if (kind === 'VENDOR') return pick({ ...base, vendorId: opts.vendorId });
    return (await pick({ ...base, customerId: opts.customerId })) ?? (await pick({ ...base, customerId: null }));
  }

  /**
   * Destination zones of an AWB. COUNTRY: zone master by country. PINCODE: the
   * pincode master's zone codes. STATE: the state master's zones. Falls back to the
   * country when the pincode / state has no zones.
   */
  async destZones(by: ZoneBy, country: string, state?: string | null, pincode?: string | null): Promise<{ zoneId: string }[]> {
    let codes: string[] = [];
    if (by === 'PINCODE' && pincode) {
      const p = await prisma.pincode.findUnique({ where: { country_pincode: { country: country.toUpperCase(), pincode: pincode.trim().toUpperCase() } }, select: { zoneCodes: true } });
      codes = splitCodes(p?.zoneCodes);
    } else if (by === 'STATE' && state) {
      const recs = await prisma.masterRecord.findMany({ where: { type: 'state', active: true }, select: { code: true, name: true, data: true } });
      const st = state.trim().toLowerCase();
      const hit = recs.find((r) => r.name.toLowerCase() === st || r.code?.toLowerCase() === st);
      codes = splitCodes((hit?.data as { zones?: unknown } | null)?.zones);
    }
    if (codes.length) {
      const z = await prisma.zone.findMany({ where: { code: { in: codes } }, select: { id: true } });
      if (z.length) return z.map((x) => ({ zoneId: x.id }));
    }
    return prisma.zoneCountry.findMany({ where: { countryCode: country }, select: { zoneId: true } });
  }

  /** The most specific active weight rule: customer + service > customer > service; a DOX/NDOX rule beats ALL. */
  async weightRule(customerId: string, serviceId: string, docType: string) {
    const [rules, any] = await Promise.all([
      prisma.weightRule.findMany({ where: { active: true, customerId: { in: [customerId] }, serviceId: { in: [serviceId] }, docType: { in: ['ALL', docType] } } }),
      prisma.weightRule.findMany({ where: { active: true, docType: { in: ['ALL', docType] }, OR: [{ customerId, serviceId: null }, { customerId: null, serviceId }] } }),
    ]);
    const score = (x: { customerId: string | null; serviceId: string | null; docType: string }) => (x.customerId ? 4 : 0) + (x.serviceId ? 2 : 0) + (x.docType !== 'ALL' ? 1 : 0);
    return [...rules, ...any].sort((a, b) => score(b) - score(a))[0] ?? null;
  }

  /** Adds rate-modifier charges (Master > Rate modifier) to a computed rate. */
  private async withModifiers<T extends RateResult>(r: T, ctx: RuleContext, side: 'SALES' | 'PURCHASE'): Promise<T> {
    const extra: { code: string; name: string; amount: Decimal; applyFsc: boolean }[] = await rulesService.modifierCharges(ctx, side, r.freight, r.fuelSurcharge);
    // Charge master "Is default" charges start on every AWB's sales billing (once, at their default amount).
    if (side === 'SALES') {
      const have = new Set([...r.charges.map((c) => c.code), ...extra.map((c) => c.code)]);
      const defs = await prisma.chargeMaster.findMany({
        where: { active: true, isDefault: true, isManual: false, defaultAmount: { gt: 0 } },
        select: { code: true, name: true, basis: true, defaultAmount: true },
      });
      for (const c of defs) {
        if (have.has(c.code)) continue;
        const amt = c.basis === 'PER_KG' ? c.defaultAmount.mul(ctx.chargeableWeight ?? 0) : c.basis === 'PERCENT' ? r.freight.mul(c.defaultAmount).div(100) : c.defaultAmount;
        extra.push({ code: c.code, name: c.name, amount: money(amt), applyFsc: false });
      }
    }
    if (!extra.length) return r;
    const add = extra.reduce((s, c) => s.add(c.amount), D(0));
    return { ...r, charges: [...r.charges, ...extra], otherCharges: money(r.otherCharges.add(add)), taxableAmount: money(r.taxableAmount.add(add)) };
  }

  async quoteService(input: {
    customerId: string; serviceId: string; destCountry: string; docType: string; actualWeight?: number; boxes: Box[]; at: Date;
    consignerWeight?: number | null; addWeight?: number | null; weightOverride?: WeightOverride | null;
    /** Extra AWB details used by the rule masters (vendor mapping, rate modifier). */
    rule?: Partial<RuleContext>;
  }): Promise<ServiceQuote> {
    // service, its weight rule and the customer's switches do not depend on each other
    const [service, rule, cust] = await Promise.all([
      prisma.service.findUnique({ where: { id: input.serviceId } }),
      this.weightRule(input.customerId, input.serviceId, input.docType),
      prisma.customer.findUnique({ where: { id: input.customerId }, select: { settings: true } }),
    ]);
    if (!service) throw new NotFoundError('Service not found');
    const minWeight = rule?.minWeight ? Number(rule.minWeight) : null;
    const add = Math.max(input.addWeight ?? 0, minWeight ?? 0) || null;
    // Customer / service / vendor switches that change weight and price (see billing-switches).
    const vend = await prisma.vendor.findUnique({ where: { id: service.vendorId }, select: { settings: true } });
    const sw = billingSwitches(cust?.settings, service.settings, vend?.settings);
    const weigh = (side: SideRules): WeightResult => {
      const w = computeWeights({
        boxes: input.boxes,
        actualWeight: input.actualWeight,
        volumetricDivisor: rule?.volumetricDivisor ?? service.volumetricDivisor,
        rounding: rule?.rounding ?? service.weightRounding,
        multiplier: rule?.multiplier ?? 1,
        volDiscountPercent: rule?.volDiscountPercent ?? 0,
        halfWeight: rule?.halfWeight ?? false,
        consignerWeight: input.consignerWeight,
        addWeight: add,
        ...side,
        lineWise: (rule?.lineWise ?? false) || !!side.lineWise,
      });
      const o = input.weightOverride;
      if (o) {
        if (o.actualWeight !== undefined) w.actualWeight = D(o.actualWeight).toDecimalPlaces(3);
        if (o.volumetricWeight !== undefined) w.volumetricWeight = D(o.volumetricWeight).toDecimalPlaces(3);
        if (o.chargeableWeight !== undefined) {
          w.chargeableWeight = D(o.chargeableWeight).toDecimalPlaces(3);
          w.basis = 'MANUAL';
        }
      }
      return w;
    };
    const weights = weigh(sw.sale);
    const purchaseWeights = changesWeights(sw.sale) || changesWeights(sw.purchase) ? weigh(sw.purchase) : weights;
    const result: ServiceQuote = { weightRuleId: rule?.id ?? null, serviceId: service.id, serviceCode: service.code, serviceName: service.name, weights, sale: null, purchase: null };
    if (weights.chargeableWeight.lte(0)) {
      result.error = 'Enter weight or box dimensions';
      return result;
    }
    const divisor = Number(rule?.volumetricDivisor ?? service.volumetricDivisor) || 5000;
    const boxes = (input.boxes ?? []).flatMap((b) =>
      Array.from({ length: b.count ?? 1 }, () => ({
        weight: Number(b.weight), maxSide: Math.max(Number(b.length), Number(b.breadth), Number(b.height)),
        length: Number(b.length), breadth: Number(b.breadth), height: Number(b.height), volumetric: (Number(b.length) * Number(b.breadth) * Number(b.height)) / divisor,
      })),
    );
    const ctx: RuleContext = {
      at: input.at, customerId: input.customerId, serviceId: service.id, vendorId: service.vendorId, destCountry: input.destCountry, docType: input.docType,
      pieces: boxes.length || undefined, actualWeight: weights.actualWeight.toNumber(), chargeableWeight: weights.chargeableWeight.toNumber(), volumetricWeight: weights.volumetricWeight.toNumber(), boxes, ...input.rule,
    };
    // Vendor mapping can send this route through another vendor (purchase side).
    const vendorId = (await rulesService.mappedVendor(ctx)) ?? service.vendorId;
    ctx.vendorId = vendorId;
    result.vendorId = vendorId;
    const r = input.rule ?? {};
    const scope: ContractScope = { productCode: r.productCode, originHubId: r.originHubId, originCountry: r.originCountry, originState: r.originState, originPincode: r.originPincode, destState: r.destState, destCity: r.destCity, destPincode: r.destPincode };
    const q = { serviceId: service.id, destCountry: input.destCountry, docType: input.docType, at: input.at, scope, zoneFromShipper: switchOn(service.settings, 'fetch_zone_from_shipper') };
    try {
      const sale = await this.findContract('CUSTOMER', { ...q, customerId: input.customerId, zoneBy: zoneByFor('CUSTOMER', service.settings, vend?.settings), originZoneBy: originZoneByFor('CUSTOMER', service.settings, vend?.settings) });
      if (sale) {
        const fsc = sw.saleFsc ? await this.fscPercent('SALES', sale, { customerId: input.customerId, serviceId: service.id, vendorId: service.vendorId, at: input.at }) : D(0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        result.sale = await this.withModifiers({ ...computeRate({ ...(sale as any), fscPercent: fsc }, weights, 0, sw.saleRate), contractId: sale.id }, ctx, 'SALES');
      } else result.error = 'No sale rate contract for this customer, service and destination';
      const purchase = await this.findContract('VENDOR', { ...q, vendorId, zoneBy: zoneByFor('VENDOR', service.settings, vend?.settings), originZoneBy: originZoneByFor('VENDOR', service.settings, vend?.settings) });
      if (purchase) {
        const fsc = await this.fscPercent('PURCHASE', purchase, { serviceId: service.id, vendorId, at: input.at });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        result.purchase = await this.withModifiers({ ...computeRate({ ...(purchase as any), fscPercent: fsc }, purchaseWeights, 0, sw.purchaseRate), contractId: purchase.id }, ctx, 'PURCHASE');
      }
    } catch (e) {
      if (e instanceof RateError) result.error = e.message;
      else throw e;
    }
    return result;
  }

  /** Rate calculator: one service, or every active service when serviceId is omitted. */
  async quote(b: QuoteBody, u: AuthUser) {
    const at = b.date ?? new Date();
    const serviceIds = b.serviceId
      ? [b.serviceId]
      // Service switch "Show service in rate calculator / rate API".
      // Lane switches: only services that run this lane.
      : (await prisma.service.findMany({ where: { active: true }, select: { id: true, code: true, settings: true } }))
          .filter((s) => applies(s.settings, 'show_in_rate_cal_rate_api') && !laneIssue(s.settings, s.code, b.originCountry ?? 'IN', b.destCountry))
          .map((s) => s.id);
    const quotes = await Promise.all(serviceIds.map((serviceId) => this.quoteService({ ...b, serviceId, at })));
    const showPurchase = hasPermission(u.permissions, 'awb.vendor:view');
    return quotes
      .map((q) => (showPurchase ? q : { ...q, purchase: undefined }))
      .sort((a, b) => (a.sale?.taxableAmount.toNumber() ?? Infinity) - (b.sale?.taxableAmount.toNumber() ?? Infinity));
  }

  // ---- FSC master ----

  async fscList(q: FscListQuery, u: AuthUser) {
    const where: Prisma.FscRuleWhereInput = {
      side: hasPermission(u.permissions, 'awb.vendor:view') ? q.side : 'SALES',
      customerId: q.customerId, serviceId: q.serviceId, vendorId: q.vendorId,
      active: q.active ? q.active === 'true' : undefined,
      ...(q.on ? { effectiveFrom: { lte: istEnd(q.on) }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: istStart(q.on) } }] } : {}),
    };
    const rows = await prisma.fscRule.findMany({ where, orderBy: [{ side: 'asc' }, { effectiveFrom: 'desc' }], take: 1000 });
    const ids = (k: 'customerId' | 'serviceId' | 'vendorId') => [...new Set(rows.map((r) => r[k]).filter((x): x is string => !!x))];
    const [cs, ss, vs] = await Promise.all([
      prisma.customer.findMany({ where: { id: { in: ids('customerId') } }, select: { id: true, code: true, name: true } }),
      prisma.service.findMany({ where: { id: { in: ids('serviceId') } }, select: { id: true, code: true } }),
      prisma.vendor.findMany({ where: { id: { in: ids('vendorId') } }, select: { id: true, code: true } }),
    ]);
    const m = new Map<string, unknown>([...cs, ...ss, ...vs].map((x) => [x.id, x]));
    const ref = (id: string | null) => (id ? m.get(id) ?? null : null);
    return rows.map((r) => ({ ...r, customer: ref(r.customerId), service: ref(r.serviceId), vendor: ref(r.vendorId) }));
  }

  async fscCreate(b: FscBody, u: AuthUser) {
    const r = await prisma.fscRule.create({ data: { ...b, createdById: u.id } });
    await audit(prisma, u.id, 'fsc', r.id, 'create', b);
    return r;
  }

  async fscUpdate(id: string, b: FscBody, u: AuthUser) {
    if (!(await prisma.fscRule.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundError('FSC not found');
    const r = await prisma.fscRule.update({ where: { id }, data: b });
    await audit(prisma, u.id, 'fsc', id, 'update', b);
    return r;
  }

  async fscDelete(id: string, u: AuthUser) {
    const r = await prisma.fscRule.findUnique({ where: { id }, select: { percent: true, side: true } });
    if (!r) throw new NotFoundError('FSC not found');
    await prisma.fscRule.delete({ where: { id } });
    await audit(prisma, u.id, 'fsc', id, 'delete', { percent: r.percent, side: r.side });
    return { ok: true };
  }

  // ---- rate contracts ----

  listContracts(q: ContractListQuery) {
    return prisma.rateContract.findMany({
      where: q,
      include: { service: true, destZone: true, customer: { select: { code: true, name: true } }, vendor: { select: { code: true, name: true } } },
      orderBy: [{ kind: 'asc' }, { effectiveFrom: 'desc' }],
    });
  }

  async getContract(id: string) {
    const c = await prisma.rateContract.findUnique({ where: { id }, include: { slabs: { orderBy: { fromWeight: 'asc' } }, charges: true } });
    if (!c) throw new NotFoundError('Not Found');
    return c;
  }

  async createContract(b: ContractBody, u: AuthUser) {
    const { slabs, charges, ...data } = b;
    if (data.kind === 'CUSTOMER') data.vendorId = null;
    const c = await prisma.rateContract.create({
      data: { ...data, slabs: { create: slabs }, charges: { create: charges } },
      include: contractInclude,
    });
    await audit(prisma, u.id, 'contract', c.id, 'create');
    return c;
  }

  /** Replaces the whole contract including slabs and charges. */
  async updateContract(id: string, b: ContractBody, u: AuthUser) {
    const { slabs, charges, ...data } = b;
    const { old, c } = await prisma.$transaction(async (tx) => {
      const existing = await tx.rateContract.findUnique({ where: { id }, include: contractInclude });
      if (!existing) throw new NotFoundError('Not Found');
      if (existing.kind !== data.kind) throw new BadRequestError('Contract kind cannot change');
      await tx.rateSlab.deleteMany({ where: { contractId: id } });
      await tx.contractCharge.deleteMany({ where: { contractId: id } });
      const updated = await tx.rateContract.update({
        where: { id },
        data: { ...data, slabs: { create: slabs }, charges: { create: charges } },
        include: contractInclude,
      });
      return { old: existing, c: updated };
    });
    await auditChange(prisma, u.id, 'contract', id, contractShape(old), contractShape(c));
    return c;
  }
}

export const ratesService = new RatesService();

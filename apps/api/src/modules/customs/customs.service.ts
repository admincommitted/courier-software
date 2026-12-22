import { BadRequestError, NotFoundError } from '../../core/http';
import { Prisma, prisma, toJson } from '../../lib/prisma';
import { audit } from '../../utils/audit';
import { csvCell } from '../../utils/csv';
import { money } from '../../utils/money';
import { nextNumber } from '../../utils/sequence';
import type { AuthUser } from '../auth/auth.types';
import { istDay, istRange } from '../reports/aggregate';
import { shipmentsService } from '../shipments/shipments.service';
import { customsHtml, eccsRows } from './documents';
import { checkEntry, CustomsForm, direction, hasErrors, shipmentDirection, suggestForm, toInr } from './rules';
import { TABS, type CreateBatchBody, type CustomsSettings, type CustomsSettingsBody, type EntryStatusBody, type FiledBody, type ListEntriesQuery, type SaveEntryBody, type Tab } from './customs.validation';

export type { CustomsSettings } from './customs.validation';

const companySettingsSelect = { name: true, customsSettings: true } as const;

const LOCKED = ['FILED', 'CLEARED'];
const shipmentInclude = {
  customer: { select: { id: true, code: true, name: true, iec: true, gstin: true, adCode: true, lutNo: true, lutValidTill: true, billingCompanyId: true } },
  service: { select: { code: true, name: true } },
  items: { orderBy: { id: 'asc' } },
  customs: { include: { batch: { select: { id: true, batchNo: true, status: true } } } },
} satisfies Prisma.ShipmentInclude;
type LoadedShipment = Prisma.ShipmentGetPayload<{ include: typeof shipmentInclude }>;
type Addr = { name?: string; company?: string; city?: string; state?: string; country?: string; taxId?: string };

const n = (v: unknown) => Number(v ?? 0);

/** Courier customs filing (CSB exports / CBE imports): entries per AWB, batches per flight, ECCS CSV and prints. */
export class CustomsService {
  /** International shipments only: India to abroad, or abroad to India. */
  private crossBorder(dir?: 'EXPORT' | 'IMPORT'): Prisma.ShipmentWhereInput {
    const exp = { originCountry: 'IN', destCountry: { not: 'IN' } };
    const imp = { originCountry: { not: 'IN' }, destCountry: 'IN' };
    if (dir === 'EXPORT') return exp;
    if (dir === 'IMPORT') return imp;
    return { OR: [exp, imp] };
  }

  async settings(companyId?: string | null): Promise<CustomsSettings & { companyName?: string }> {
    const c = companyId
      ? await prisma.company.findUnique({ where: { id: companyId } })
      : await prisma.company.findFirst({ where: { active: true }, orderBy: { createdAt: 'asc' } });
    if (!c) return {};
    const s = (c.customsSettings ?? {}) as CustomsSettings;
    return { ...s, courierName: s.courierName || c.name, companyName: c.name };
  }

  async saveSettings(companyId: string, input: CustomsSettingsBody, user: AuthUser) {
    const c = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
    if (!c) throw new NotFoundError('Company not found');
    await prisma.company.update({ where: { id: companyId }, data: { customsSettings: toJson(input) } });
    await audit(prisma, user.id, 'company', companyId, 'customs-settings', input);
    return this.settings(companyId);
  }

  private async load(awb: string, user: AuthUser): Promise<LoadedShipment> {
    const s = await prisma.shipment.findFirst({
      where: { AND: [{ awbNo: awb.toUpperCase() }, shipmentsService.hubScope(user)] },
      include: shipmentInclude,
    });
    if (!s) throw new NotFoundError('AWB not found');
    if (!shipmentDirection(s.originCountry, s.destCountry)) throw new BadRequestError('Domestic shipment: no customs filing needed');
    return s;
  }

  /** What we would fill in for a shipment that has no customs entry yet. */
  private draft(s: LoadedShipment) {
    const shipper = (s.shipper ?? {}) as Addr;
    const consignee = (s.consignee ?? {}) as Addr;
    const dir = shipmentDirection(s.originCountry, s.destCountry)!;
    const cu = s.customer;
    const inr = s.currency === 'INR';
    const lutValid = cu.lutNo && (!cu.lutValidTill || istDay(cu.lutValidTill) >= istDay(new Date()));
    const picked = (s as any).csbForm as SaveEntryBody['form'] | null;
    const form = picked && dir === 'EXPORT' ? picked : suggestForm({
      originCountry: s.originCountry,
      destCountry: s.destCountry,
      docType: s.docType,
      valueInr: inr ? n(s.declaredValue) : 0,
      hasIec: !!cu.iec,
    })!;
    return {
      form,
      invoiceNo: (s as any).commercialInvoiceNo ?? s.referenceNo ?? null,
      invoiceDate: (s as any).commercialInvoiceDate ? istDay((s as any).commercialInvoiceDate) : istDay(s.bookingDate),
      currency: s.currency,
      exchangeRate: 1,
      invoiceValueFc: n(s.declaredValue),
      iec: dir === 'EXPORT' ? cu.iec : null,
      adCode: dir === 'EXPORT' ? cu.adCode : null,
      gstin: dir === 'EXPORT' ? cu.gstin : (consignee.taxId ?? null),
      kycType: null as string | null,
      kycNo: null as string | null,
      taxStatus: (form === 'CSB_V' ? (lutValid && !(s as any).igstPaid ? 'LUT' : 'IGST_PAID') : 'NOT_APPLICABLE') as SaveEntryBody['taxStatus'],
      lutNo: form === 'CSB_V' && lutValid ? cu.lutNo : null,
      igstAmount: ((s as any).items ?? []).reduce((t: number, i: any) => t + Number(i.igstAmount ?? 0), 0),
      stateOfOrigin: dir === 'EXPORT' ? (shipper.state ?? null) : null,
      districtOfOrigin: dir === 'EXPORT' ? (shipper.city ?? null) : null,
      ecommerce: (s as any).exportType === 'ECOMMERCE',
      dutyAmount: 0,
      remarks: null as string | null,
    };
  }

  private checks(s: LoadedShipment, e: Omit<SaveEntryBody, 'items' | 'invoiceDate'> & { invoiceDate?: string | Date | null }, items: { description: string; hsCode: string | null; quantity: number; unitValue: unknown }[]) {
    return checkEntry({
      ...e,
      docType: s.docType,
      originCountry: s.originCountry,
      destCountry: s.destCountry,
      exchangeRate: n(e.exchangeRate),
      invoiceValueFc: n(e.invoiceValueFc),
      igstAmount: n(e.igstAmount),
      items: items.map((i) => ({ description: i.description, hsCode: i.hsCode, quantity: i.quantity, unitValue: n(i.unitValue) })),
    });
  }

  private view(s: LoadedShipment, settings: CustomsSettings) {
    const saved = s.customs;
    const entry = saved
      ? {
          ...saved,
          invoiceDate: saved.invoiceDate ? saved.invoiceDate.toISOString().slice(0, 10) : null,
          exchangeRate: n(saved.exchangeRate),
          invoiceValueFc: n(saved.invoiceValueFc),
          valueInr: n(saved.valueInr),
          igstAmount: n(saved.igstAmount),
          dutyAmount: n(saved.dutyAmount),
        }
      : null;
    const values = entry ?? this.draft(s);
    const checks = this.checks(s, values as any, s.items);
    return {
      shipment: {
        id: s.id, awbNo: s.awbNo, bookingDate: s.bookingDate, status: s.status, docType: s.docType, pieces: s.pieces,
        actualWeight: s.actualWeight, chargeableWeight: s.chargeableWeight, originCountry: s.originCountry, destCountry: s.destCountry,
        destCity: s.destCity, shipper: s.shipper, consignee: s.consignee, contents: s.contents, declaredValue: s.declaredValue, currency: s.currency,
        forwardingNo: s.forwardingNo, customer: { id: s.customer.id, code: s.customer.code, name: s.customer.name }, service: s.service,
      },
      direction: shipmentDirection(s.originCountry, s.destCountry),
      saved: !!saved,
      entry: entry ?? { ...values, status: 'DRAFT', valueInr: toInr(values.invoiceValueFc, values.exchangeRate) },
      items: s.items.map((i) => ({ id: i.id, description: i.description, hsCode: i.hsCode, quantity: i.quantity, unit: i.unit, unitValue: n(i.unitValue) })),
      checks,
      locked: !!saved && LOCKED.includes(saved.status),
      settings,
    };
  }

  async get(awb: string, user: AuthUser) {
    const s = await this.load(awb, user);
    return this.view(s, await this.settings(s.customer.billingCompanyId));
  }

  async save(awb: string, input: SaveEntryBody, user: AuthUser) {
    const s = await this.load(awb, user);
    const prev = s.customs;
    if (prev && LOCKED.includes(prev.status)) throw new BadRequestError(`Already ${prev.status.toLowerCase()} with customs; it can not be changed here`);
    const dir = shipmentDirection(s.originCountry, s.destCountry)!;
    if (direction(input.form as CustomsForm) !== dir) throw new BadRequestError(`This AWB is an ${dir.toLowerCase()}; pick a ${dir === 'EXPORT' ? 'CSB' : 'CBE'} form`);

    const items = input.items ?? s.items.map((i) => ({ ...i, unitValue: n(i.unitValue) }));
    const { items: _i, invoiceDate, ...fields } = input;
    const checks = this.checks(s, { ...fields, invoiceDate }, items);
    const ok = !hasErrors(checks);
    // A held entry stays held until customs clears it; otherwise READY once every check passes.
    const status = prev?.status === 'HELD' ? 'HELD' : ok ? 'READY' : 'DRAFT';
    // An entry that is no longer ready drops out of a batch that is not filed yet.
    const dropBatch = !ok && prev?.batchId && prev.batch?.status === 'READY';

    const data = {
      ...fields,
      invoiceDate: invoiceDate ? new Date(`${invoiceDate}T00:00:00Z`) : null,
      valueInr: money(toInr(input.invoiceValueFc, input.exchangeRate)),
      igstAmount: money(input.igstAmount),
      dutyAmount: money(input.dutyAmount),
      status,
      updatedById: user.id,
      ...(dropBatch ? { batchId: null } : {}),
    } as const;

    await prisma.$transaction(async (tx) => {
      if (input.items) {
        await tx.shipmentItem.deleteMany({ where: { shipmentId: s.id } });
        await tx.shipmentItem.createMany({ data: input.items.map((i) => ({ ...i, shipmentId: s.id })) });
      }
      await tx.customsEntry.upsert({ where: { shipmentId: s.id }, create: { ...data, shipmentId: s.id }, update: data });
    });
    await audit(prisma, user.id, 'customs', s.awbNo, prev ? 'update' : 'create', { form: input.form, status, errors: checks.filter((c) => c.level === 'error').length });
    return this.get(awb, user);
  }

  /** Worklist: pending = international AWBs with no entry or failing checks. */
  async list(q: ListEntriesQuery, user: AuthUser) {
    const range = q.from || q.to ? { bookingDate: istRange(q.from ?? '2000-01-01', q.to ?? istDay(new Date())) } : {};
    const base: Prisma.ShipmentWhereInput = {
      AND: [shipmentsService.hubScope(user), this.crossBorder(q.direction), { status: { not: 'CANCELLED' } }, range, q.q ? { awbNo: { contains: q.q.toUpperCase() } } : {}],
    };
    const tabWhere = (t: Tab): Prisma.ShipmentWhereInput => {
      if (t === 'pending') return { OR: [{ customs: { is: null } }, { customs: { is: { status: 'DRAFT' } } }] };
      return { customs: { is: { status: t.toUpperCase() } } };
    };
    const [rows, ...counts] = await Promise.all([
      prisma.shipment.findMany({
        where: { AND: [base, tabWhere(q.tab)] },
        orderBy: { bookingDate: 'desc' },
        take: 500,
        select: {
          id: true, awbNo: true, bookingDate: true, status: true, docType: true, originCountry: true, destCountry: true, destCity: true, pieces: true,
          chargeableWeight: true, declaredValue: true, currency: true, consignee: true,
          customer: { select: { code: true, name: true } },
          customs: { select: { id: true, form: true, status: true, valueInr: true, filedRef: true, holdReason: true, batch: { select: { id: true, batchNo: true } } } },
        },
      }),
      ...TABS.map((t) => prisma.shipment.count({ where: { AND: [base, tabWhere(t)] } })),
    ]);
    return {
      counts: Object.fromEntries(TABS.map((t, i) => [t, counts[i]])),
      rows: rows.map((r) => ({ ...r, direction: shipmentDirection(r.originCountry, r.destCountry), consigneeName: (r.consignee as Addr)?.name ?? null, consignee: undefined })),
    };
  }

  // ---------- batches (one flight / MAWB filed together) ----------

  async createBatch(input: CreateBatchBody, user: AuthUser) {
    let shipmentWhere: Prisma.ShipmentWhereInput;
    if (input.manifestId) {
      const m = await prisma.manifest.findUnique({ where: { id: input.manifestId } });
      if (!m) throw new NotFoundError('Manifest not found');
      input.mawbNo ??= m.mawbNo;
      input.flightNo ??= m.flightNo?.toUpperCase() ?? null;
      input.flightDate ??= m.departureAt ? istDay(m.departureAt) : null;
      shipmentWhere = { bag: { manifestId: m.id } };
    } else {
      shipmentWhere = { awbNo: { in: [...new Set(input.awbs!.map((a) => a.toUpperCase()))] } };
    }
    const list = await prisma.shipment.findMany({
      where: { AND: [shipmentWhere, shipmentsService.hubScope(user), this.crossBorder(input.direction)] },
      select: { awbNo: true, customs: { select: { id: true, status: true, batchId: true, form: true } } },
    });
    if (input.awbs) {
      const found = new Set(list.map((s) => s.awbNo));
      const missing = input.awbs.map((a) => a.toUpperCase()).filter((a) => !found.has(a));
      if (missing.length) throw new BadRequestError(`Not ${input.direction.toLowerCase()} AWBs (or not found): ${missing.slice(0, 20).join(', ')}`);
    }
    if (!list.length) throw new BadRequestError(`No ${input.direction.toLowerCase()} AWBs in that manifest`);
    const notReady = list.filter((s) => s.customs?.status !== 'READY').map((s) => s.awbNo);
    if (notReady.length) throw new BadRequestError(`Fix customs details first (not ready): ${notReady.slice(0, 20).join(', ')}${notReady.length > 20 ? ` and ${notReady.length - 20} more` : ''}`);
    const inBatch = list.filter((s) => s.customs!.batchId).map((s) => s.awbNo);
    if (inBatch.length) throw new BadRequestError(`Already in another batch: ${inBatch.slice(0, 20).join(', ')}`);

    const settings = await this.settings();
    const batch = await prisma.$transaction(async (tx) => {
      const b = await tx.customsBatch.create({
        data: {
          batchNo: await nextNumber(tx, input.direction === 'EXPORT' ? 'CSBB' : 'CBEB', 6),
          direction: input.direction,
          port: input.port ?? (input.direction === 'EXPORT' ? settings.exportPort : settings.importPort) ?? null,
          mawbNo: input.mawbNo ?? null,
          flightNo: input.flightNo ?? null,
          flightDate: input.flightDate ? new Date(`${input.flightDate}T00:00:00Z`) : null,
          manifestId: input.manifestId ?? null,
          createdById: user.id,
        },
      });
      const ids = list.map((s) => s.customs!.id);
      // Guarded update so two people batching the same AWB at once can't both win.
      const r = await tx.customsEntry.updateMany({ where: { id: { in: ids }, batchId: null, status: 'READY' }, data: { batchId: b.id } });
      if (r.count !== ids.length) throw new BadRequestError('Some AWBs changed while batching; please try again');
      return b;
    });
    await audit(prisma, user.id, 'customs-batch', batch.id, 'create', { batchNo: batch.batchNo, awbs: list.length });
    return this.batch(batch.id);
  }

  listBatches() {
    return prisma.customsBatch.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { _count: { select: { entries: true } } } });
  }

  async batch(id: string) {
    const b = await prisma.customsBatch.findUnique({
      where: { id },
      include: {
        entries: {
          orderBy: { shipment: { awbNo: 'asc' } },
          include: {
            shipment: {
              select: {
                id: true, awbNo: true, bookingDate: true, docType: true, pieces: true, actualWeight: true, chargeableWeight: true, originCountry: true, destCountry: true,
                destCity: true, shipper: true, consignee: true, forwardingNo: true, contents: true, items: { orderBy: { id: 'asc' } },
                customer: { select: { code: true, name: true, billingCompanyId: true } },
              },
            },
          },
        },
      },
    });
    if (!b) throw new NotFoundError('Batch not found');
    return b;
  }

  async removeEntry(batchId: string, entryId: string, user: AuthUser) {
    const b = await prisma.customsBatch.findUnique({ where: { id: batchId } });
    if (!b) throw new NotFoundError('Batch not found');
    if (b.status !== 'READY') throw new BadRequestError('Batch is already filed');
    const r = await prisma.customsEntry.updateMany({ where: { id: entryId, batchId }, data: { batchId: null } });
    if (!r.count) throw new NotFoundError('AWB is not in this batch');
    await audit(prisma, user.id, 'customs-batch', batchId, 'remove', { entryId });
    return this.batch(batchId);
  }

  async markFiled(batchId: string, input: FiledBody, user: AuthUser) {
    const b = await this.batch(batchId);
    if (b.status !== 'READY') throw new BadRequestError('Batch is already filed');
    if (!b.entries.length) throw new BadRequestError('Batch has no AWBs');
    const refByAwb = new Map(input.refs.map((r) => [r.awbNo.toUpperCase(), r.filedRef]));
    const unknown = [...refByAwb.keys()].filter((a) => !b.entries.some((e) => e.shipment.awbNo === a));
    if (unknown.length) throw new BadRequestError(`Not in this batch: ${unknown.slice(0, 20).join(', ')}`);
    const now = new Date();
    await prisma.$transaction([
      ...b.entries.map((e) =>
        prisma.customsEntry.update({ where: { id: e.id }, data: { status: 'FILED', filedAt: now, filedRef: refByAwb.get(e.shipment.awbNo) ?? input.filedRef ?? e.filedRef } }),
      ),
      prisma.customsBatch.update({ where: { id: b.id }, data: { status: 'FILED', filedAt: now } }),
    ]);
    await audit(prisma, user.id, 'customs-batch', b.id, 'filed', { refs: input.refs.length, filedRef: input.filedRef });
    return this.batch(b.id);
  }

  /** Customs outcome for one AWB after filing: cleared, held (query) or back to filed. */
  async setStatus(entryId: string, input: EntryStatusBody, user: AuthUser) {
    const e = await prisma.customsEntry.findUnique({ where: { id: entryId }, include: { shipment: { select: { awbNo: true } } } });
    if (!e) throw new NotFoundError('Customs entry not found');
    if (!['FILED', 'HELD', 'CLEARED'].includes(e.status)) throw new BadRequestError('File it with customs first');
    await prisma.customsEntry.update({
      where: { id: e.id },
      data: {
        status: input.status,
        clearedAt: input.status === 'CLEARED' ? new Date() : null,
        holdReason: input.status === 'HELD' ? input.reason : null,
        dutyAmount: input.dutyAmount !== undefined ? money(input.dutyAmount) : undefined,
      },
    });
    if (e.batchId) {
      const open = await prisma.customsEntry.count({ where: { batchId: e.batchId, status: { not: 'CLEARED' } } });
      await prisma.customsBatch.update({ where: { id: e.batchId }, data: { status: open ? 'FILED' : 'CLEARED' } });
    }
    await audit(prisma, user.id, 'customs', e.shipment.awbNo, input.status.toLowerCase(), { reason: input.reason });
    return { id: e.id, status: input.status };
  }

  async batchCsv(id: string) {
    const b = await this.batch(id);
    const settings = await this.settings(b.entries[0]?.shipment.customer.billingCompanyId);
    const rows = eccsRows(b, settings);
    return { name: `${b.batchNo}-eccs.csv`, csv: '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n' };
  }

  async batchHtml(id: string) {
    const b = await this.batch(id);
    const settings = await this.settings(b.entries[0]?.shipment.customer.billingCompanyId);
    return customsHtml(b.entries.map((e) => ({ entry: e, shipment: e.shipment })), settings, b);
  }

  async entryHtml(awb: string, user: AuthUser) {
    const s = await this.load(awb, user);
    if (!s.customs) throw new BadRequestError('Save the customs details first');
    const batch = s.customs.batchId ? await prisma.customsBatch.findUnique({ where: { id: s.customs.batchId } }) : null;
    return customsHtml([{ entry: s.customs, shipment: s }], await this.settings(s.customer.billingCompanyId), batch);
  }
}


export const customsService = new CustomsService();

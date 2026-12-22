import { BadRequestError, NotFoundError } from '../../core/http';
import { prisma, toJson } from '../../lib/prisma';
import { auditChange } from '../../utils/audit';
import type { AuthUser } from '../auth/auth.types';
import { serviceSettings } from '../masters/party-settings';
import { credentialStatus, docKind, MappingService, resolveApiCode, resolveProfile } from './api-mapping';
import type { MappingUpdateBody } from './carriers.validation';
import { loadCredentials, maskSecrets } from './credentials';
import { RecordingHttp } from './http';
import { ADAPTERS, getAdapter } from './registry';
import { BookingResult, CarrierAdapter, CarrierContext, CarrierError, CarrierShipment, TrackingResult } from './types';

type ServiceRef = MappingService;

/**
 * Carrier APIs (booking, tracking, connection test) through the adapters in ./adapters.
 * Every call is written to CarrierLog with the requests and answers (secrets masked).
 */
export class CarriersService {
  adapterFor(service: ServiceRef): CarrierAdapter {
    const adapter = getAdapter(service.vendor.carrierCode);
    if (!adapter) throw new BadRequestError(`No carrier adapter "${service.vendor.carrierCode}"`);
    return adapter;
  }

  private context(adapter: CarrierAdapter, service: ServiceRef): { ctx: CarrierContext; http: RecordingHttp } {
    const { profile } = resolveProfile(service, adapter.code);
    const http = new RecordingHttp(adapter.code);
    const credentials = loadCredentials(profile, adapter.requiredCredentials, adapter.code);
    return { ctx: { credentials, http }, http };
  }

  private async log(
    adapter: CarrierAdapter,
    operation: string,
    shipmentId: string | null,
    http: RecordingHttp | null,
    started: number,
    error?: unknown,
  ) {
    const calls = http?.calls ?? [];
    await prisma.carrierLog.create({
      data: {
        shipmentId,
        carrier: adapter.code,
        operation,
        success: !error,
        durationMs: Date.now() - started,
        request: toJson(maskSecrets(calls.map((c) => ({ method: c.method, url: c.url, body: c.request })))),
        response: toJson(maskSecrets(calls.map((c) => ({ status: c.status, body: c.response, error: c.error })))),
        error: error ? String((error as Error).message ?? error).slice(0, 1000) : null,
      },
    });
  }

  async book(shipmentId: string, service: ServiceRef, shipment: CarrierShipment): Promise<BookingResult> {
    const adapter = this.adapterFor(service);
    if (!adapter.capabilities.booking) throw new BadRequestError(`${adapter.name} has no booking API`);
    const started = Date.now();
    let http: RecordingHttp | null = null;
    try {
      const c = this.context(adapter, service);
      http = c.http;
      const result = await adapter.createShipment(c.ctx, shipment);
      await this.log(adapter, 'BOOK', shipmentId, http, started);
      return result;
    } catch (e) {
      await this.log(adapter, 'BOOK', shipmentId, http, started, e);
      if (e instanceof CarrierError) throw new BadRequestError(e.message);
      throw e;
    }
  }

  async track(service: ServiceRef, forwardingNos: string[]): Promise<TrackingResult[]> {
    const adapter = this.adapterFor(service);
    if (!adapter.capabilities.tracking) return [];
    const started = Date.now();
    let http: RecordingHttp | null = null;
    try {
      const c = this.context(adapter, service);
      http = c.http;
      const result = await adapter.track(c.ctx, forwardingNos);
      await this.log(adapter, 'TRACK', null, http, started);
      return result;
    } catch (e) {
      await this.log(adapter, 'TRACK', null, http, started, e);
      throw e;
    }
  }

  /** The API code and credentials profile a booking of this shipment would use. */
  apiCodeFor(service: ServiceRef, docType: string, actualWeight: number) {
    return resolveApiCode(service, docKind(docType, actualWeight)).code;
  }

  private row(s: ServiceRef & { id: string; name: string; active: boolean; autoBook: boolean; vendor: { id: string; code: string; name: string; carrierCode: string; settings: unknown } }) {
    const adapter = getAdapter(s.vendor.carrierCode);
    const own = serviceSettings(s.settings);
    const ven = (s.vendor.settings && typeof s.vendor.settings === 'object' ? s.vendor.settings : {}) as Record<string, unknown>;
    const profile = resolveProfile(s, adapter?.code ?? s.vendor.carrierCode);
    const credentials = adapter ? credentialStatus(adapter, profile.profile) : { profile: profile.profile, ready: false, present: [], missing: [] };
    return {
      serviceId: s.id, serviceCode: s.code, serviceName: s.name, active: s.active, autoBook: s.autoBook,
      vendor: { id: s.vendor.id, code: s.vendor.code, name: s.vendor.name },
      adapter: adapter ? { code: adapter.code, name: adapter.name, capabilities: adapter.capabilities, canTest: !!adapter.testConnection } : { code: s.vendor.carrierCode, name: 'Unknown adapter', capabilities: null, canTest: false },
      // What a user typed (editable here)
      carrierServiceCode: s.carrierServiceCode, credentialProfile: s.credentialProfile,
      apiDoxCode: own.apiDoxCode ?? null, apiNonDoxCode: own.apiNonDoxCode ?? null, apiEnvelopeCode: own.apiEnvelopeCode ?? null,
      vendorCodes: { dox: (ven.apiDoxCode as string) || null, nonDox: (ven.apiNonDoxCode as string) || null, envelope: (ven.apiEnvelopeCode as string) || null },
      // What a booking will really send
      effective: {
        DOX: resolveApiCode(s, 'DOX'), NDOX: resolveApiCode(s, 'NDOX'), ENVELOPE: resolveApiCode(s, 'ENVELOPE'),
        profile,
      },
      credentials,
    };
  }

  async mapping() {
    const list = await prisma.service.findMany({ orderBy: { code: 'asc' }, include: { vendor: true } });
    return list.map((s) => this.row(s));
  }

  async mappingOne(id: string) {
    const s = await prisma.service.findUnique({ where: { id }, include: { vendor: true } });
    if (!s) throw new NotFoundError('Service not found');
    return this.row(s);
  }

  async updateMapping(id: string, b: MappingUpdateBody, user: AuthUser) {
    const s = await prisma.service.findUnique({ where: { id } });
    if (!s) throw new NotFoundError('Service not found');
    const settings = serviceSettings(s.settings);
    for (const k of ['apiDoxCode', 'apiNonDoxCode', 'apiEnvelopeCode'] as const) if (k in b) settings[k] = b[k] ?? null;
    const data: Record<string, unknown> = { settings: toJson(settings) };
    if ('carrierServiceCode' in b) data.carrierServiceCode = b.carrierServiceCode ?? null;
    if ('credentialProfile' in b) data.credentialProfile = b.credentialProfile ? b.credentialProfile.toUpperCase() : null;
    if (b.autoBook !== undefined) data.autoBook = b.autoBook;
    await prisma.service.update({ where: { id }, data });
    const old = serviceSettings(s.settings);
    const before = { carrierServiceCode: s.carrierServiceCode, credentialProfile: s.credentialProfile, autoBook: s.autoBook, apiDoxCode: old.apiDoxCode, apiNonDoxCode: old.apiNonDoxCode, apiEnvelopeCode: old.apiEnvelopeCode };
    const after = { ...before, ...Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'settings')), apiDoxCode: settings.apiDoxCode, apiNonDoxCode: settings.apiNonDoxCode, apiEnvelopeCode: settings.apiEnvelopeCode };
    await auditChange(prisma, user.id, 'service', id, before, after, 'api-mapping');
    return this.mappingOne(id);
  }

  /** Calls the carrier's login (or similar) with this service's credentials. Never books anything. */
  async test(id: string) {
    const s = await prisma.service.findUnique({ where: { id }, include: { vendor: true } });
    if (!s) throw new NotFoundError('Service not found');
    const adapter = getAdapter(s.vendor.carrierCode);
    if (!adapter) return { ok: false, message: `No carrier adapter "${s.vendor.carrierCode}"` };
    if (adapter.code === 'manual') return { ok: false, message: 'This vendor has no API (manual). Nothing to test.' };
    const status = credentialStatus(adapter, resolveProfile(s, adapter.code).profile);
    if (!status.ready) return { ok: false, message: `Credentials missing: ${status.missing.join(', ')}` };
    if (!adapter.testConnection) return { ok: true, message: 'Credentials are set. This adapter has no test call yet.' };
    const started = Date.now();
    let http: RecordingHttp | null = null;
    try {
      const c = this.context(adapter, s);
      http = c.http;
      const message = await adapter.testConnection(c.ctx);
      await this.log(adapter, 'TEST', null, http, started);
      return { ok: true, message, durationMs: Date.now() - started };
    } catch (e) {
      await this.log(adapter, 'TEST', null, http, started, e);
      return { ok: false, message: String((e as Error).message ?? e).slice(0, 300), durationMs: Date.now() - started };
    }
  }

  /** The carrier adapters this API knows (carrier list screen). */
  adapters() {
    return ADAPTERS.map((a) => ({
      code: a.code,
      name: a.name,
      capabilities: a.capabilities,
      requiredCredentials: a.requiredCredentials,
    }));
  }
}

export const carriersService = new CarriersService();

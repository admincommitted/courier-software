import { childLogger } from '../../core/logger';
import { NotFoundError } from '../../core/http';
import { prisma } from '../../lib/prisma';
import { docUrl } from '../../utils/doc-link';
import { carriersService } from '../carriers/carriers.service';
import type { CarrierEvent } from '../carriers/types';
import { serviceSettings, switchOn } from '../masters/party-settings';
import { swOn } from '../notifications/switch-map';
import { advanceStatus, eventToStatus, FINAL_STATUSES } from '../shipments/status';

const log = childLogger('tracking');

/** Carrier numbers sent to a carrier tracking API in one call. */
const TRACK_BATCH = 25;

export type NewTrackingEvent = {
  code: string;
  description: string;
  location?: string;
  eventAt: Date;
  source: 'MANUAL' | 'CARRIER' | 'SYSTEM';
  externalKey?: string;
  createdById?: string;
};

/**
 * Tracking website switches (service, then vendor):
 *  - hide forwarding no.; show forwarding no. 2 instead of 1; no link on the forwarding no.
 *  - POD on the website: customer switch "Show POD on website", unless the service / vendor hides it
 * The link is the service (else vendor) tracking URL; "{no}" in it is replaced, else the no. is added at the end.
 */
export function websiteTracking(s: { forwardingNo: string | null; forwardingNo2: string | null; hasPod: boolean }, customer: unknown, service: unknown, vendor: unknown) {
  const sv = serviceSettings(service);
  const vOn = (k: string) => switchOn(vendor, k);
  const hide = sv.hideForwardingNoOnWebsite || switchOn(sv, 'hide_forwarding_no_from_website');
  const second = sv.sendForwardingNo2 || switchOn(sv, 'send_forwarding_no_2_in_website') || vOn('send_forwarding_no_2_in_website');
  const no = hide ? null : (second ? s.forwardingNo2 : s.forwardingNo) || null;
  const noLink = switchOn(sv, 'dont_show_link_on_click') || vOn('dont_show_click_link');
  const url = sv.trackingUrl || ((vendor as { trackingUrl?: string } | null)?.trackingUrl ?? null);
  const forwardingLink = no && url && !noLink ? (url.includes('{no}') ? url.replace('{no}', encodeURIComponent(no)) : url + encodeURIComponent(no)) : null;
  const showPod = s.hasPod && swOn(customer, 'show_pod_on_website') && !switchOn(sv, 'hide_pod_image_from_website') && !vOn('hide_pod_image_from_website');
  return { forwardingNo: no, forwardingLink, showPod };
}

export class TrackingService {
  private running = false;

  /**
   * Adds one event and moves the shipment status forward (never backwards).
   * An event with an externalKey already saved is skipped (returns null).
   */
  async addEvent(shipmentId: string, e: NewTrackingEvent) {
    return prisma.$transaction(async (tx) => {
      const s = await tx.shipment.findUnique({ where: { id: shipmentId }, select: { status: true } });
      if (!s) throw new NotFoundError('Shipment not found');
      if (e.externalKey) {
        const exists = await tx.trackingEvent.findUnique({ where: { shipmentId_externalKey: { shipmentId, externalKey: e.externalKey } }, select: { id: true } });
        if (exists) return null;
      }
      const event = await tx.trackingEvent.create({ data: { shipmentId, ...e } });
      const next = advanceStatus(s.status, eventToStatus(e.code));
      if (next) {
        await tx.shipment.update({
          where: { id: shipmentId },
          data: { status: next, deliveredAt: next === 'DELIVERED' ? e.eventAt : undefined },
        });
      }
      return event;
    });
  }

  /** Pull tracking from carrier APIs for every open shipment that has a forwarding number. */
  async syncAll(): Promise<{ checked: number; newEvents: number; errors: number }> {
    if (this.running) return { checked: 0, newEvents: 0, errors: 0 };
    this.running = true;
    let checked = 0;
    let newEvents = 0;
    let errors = 0;
    try {
      const open = await prisma.shipment.findMany({
        where: { forwardingNo: { not: null }, status: { notIn: FINAL_STATUSES } },
        select: { id: true, forwardingNo: true, serviceId: true },
        take: 5000,
      });
      const byService = new Map<string, typeof open>();
      for (const s of open) {
        const list = byService.get(s.serviceId);
        if (list) list.push(s);
        else byService.set(s.serviceId, [s]);
      }
      // all services in one query instead of one per service
      const services = await prisma.service.findMany({ where: { id: { in: [...byService.keys()] } }, include: { vendor: true } });
      for (const service of services) {
        const list = byService.get(service.id) ?? [];
        for (let i = 0; i < list.length; i += TRACK_BATCH) {
          const batch = list.slice(i, i + TRACK_BATCH);
          try {
            const results = await carriersService.track(service, batch.map((b) => b.forwardingNo!));
            checked += batch.length;
            const byNo = new Map(batch.map((b) => [b.forwardingNo, b]));
            for (const r of results) {
              const ship = byNo.get(r.forwardingNo);
              if (!ship) continue;
              newEvents += await this.saveCarrierEvents(ship.id, r.events);
            }
          } catch (e) {
            errors++;
            log.warn(`Tracking sync failed for ${service.code}: ${(e as Error).message}`);
          }
        }
      }
    } finally {
      this.running = false;
    }
    return { checked, newEvents, errors };
  }

  async saveCarrierEvents(shipmentId: string, events: CarrierEvent[]) {
    let added = 0;
    for (const e of [...events].sort((a, b) => a.eventAt.getTime() - b.eventAt.getTime())) {
      const r = await this.addEvent(shipmentId, { ...e, source: 'CARRIER' });
      if (r) added++;
    }
    return added;
  }

  /** Public tracking page data: no prices, no vendor, no addresses; forwarding no. and POD as the switches allow. */
  async publicTrack(awbNo: string) {
    const s = await prisma.shipment.findUnique({
      where: { awbNo: awbNo.toUpperCase() },
      select: {
        id: true,
        awbNo: true,
        bookingDate: true,
        status: true,
        originCountry: true,
        destCountry: true,
        destCity: true,
        pieces: true,
        deliveredAt: true,
        forwardingNo: true,
        forwardingNo2: true,
        podPath: true,
        customer: { select: { settings: true } },
        service: { select: { settings: true, vendor: { select: { settings: true } } } },
        events: { orderBy: { eventAt: 'desc' }, select: { code: true, description: true, location: true, eventAt: true } },
      },
    });
    if (!s || s.status === 'CANCELLED') throw new NotFoundError('AWB not found');
    const { id, forwardingNo, forwardingNo2, podPath, customer, service, ...rest } = s;
    const w = websiteTracking({ forwardingNo, forwardingNo2, hasPod: !!podPath }, customer.settings, service.settings, service.vendor.settings);
    return { ...rest, forwardingNo: w.forwardingNo, forwardingLink: w.forwardingLink, podUrl: w.showPod ? docUrl({ k: 'pod', i: id }) : null };
  }
}

export const trackingService = new TrackingService();

/**
 * Carrier tracking sync every TRACKING_POLL_MINUTES minutes (0 or unset = off). Returns the stop function.
 */
export function startTrackingSyncJob(): () => void {
  const minutes = Number(process.env.TRACKING_POLL_MINUTES ?? 0);
  if (!(minutes > 0)) return () => {};
  const timer = setInterval(() => void trackingService.syncAll().catch((err) => log.error({ err }, 'Tracking sync failed')), minutes * 60_000);
  log.info(`Carrier tracking sync every ${minutes} min`);
  return () => clearInterval(timer);
}

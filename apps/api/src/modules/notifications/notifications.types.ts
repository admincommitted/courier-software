import type { Channel, EventKey, Recipient } from './templates';

/** Shipper / consignee address as stored on the AWB (JSON column). */
export type Address = { name?: string; company?: string; phone?: string; email?: string; country?: string } | null;

/** A customer's own alert settings (customer.settings.notify). */
export type NotifySettings = { email?: string; phone?: string; off?: string[] };

/** One thing that happened, ready to be turned into messages. */
export interface Happening {
  event: EventKey;
  /** dedupe base: same event on the same object is sent once per template */
  key: string;
  vars: Record<string, unknown>;
  customer: { id: string; name: string; email: string | null; phone: string | null; settings: unknown } | null;
  shipmentId?: string;
  consignee?: Address;
  shipper?: Address;
  /** complaint contact, used before the customer's own address */
  contact?: { email?: string | null; phone?: string | null };
  /** only these channels / recipients */
  channels?: Channel[];
  recipients?: Recipient[];
  /** "CHANNEL:RECIPIENT" pairs not to send */
  skip?: string[];
  /** only these of the governing switches count for this happening */
  switchKeys?: string[];
  /** staff asked for it: send whatever the switches and template say */
  bypass?: boolean;
}

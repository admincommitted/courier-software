/**
 * Customer KYC from the portal. The customer fills in a KYC type, number and a
 * document; staff verify or reject it. With the customer switch "Show KYC page
 * in customer portal after login", the portal opens this page after login until
 * the KYC is submitted (and again if it is rejected).
 * Kept in Customer.settings.kyc. Routes: ./kyc/ (portal side and staff side).
 */
import { swOn } from '../notifications/switch-map';

export const CUSTOMER_KYC_TYPES = ['GSTIN', 'PAN', 'AADHAAR', 'PASSPORT', 'VOTER_ID', 'OTHER'] as const;

export interface CustomerKyc {
  type: string;
  number: string;
  docPath?: string | null;
  status: 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
  note?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export const kycOf = (settings: unknown): CustomerKyc | null => (settings as { kyc?: CustomerKyc } | null)?.kyc ?? null;

/** What the portal may see: no file path. */
export const kycView = (k: CustomerKyc | null) =>
  k ? { type: k.type, number: k.number, status: k.status, note: k.note ?? null, submittedAt: k.submittedAt, reviewedAt: k.reviewedAt ?? null, hasDoc: !!k.docPath } : null;

/** Portal must open the KYC page: switch on and nothing submitted (or it was rejected). */
export const kycRequired = (settings: unknown) => swOn(settings, 'show_kyc_after_login') && (!kycOf(settings) || kycOf(settings)!.status === 'REJECTED');

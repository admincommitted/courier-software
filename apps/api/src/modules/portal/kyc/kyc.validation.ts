import { z } from 'zod';
import { CUSTOMER_KYC_TYPES } from '../kyc';

/** Multipart fields of the portal KYC form (checked in the service: the error text lists each field). */
export const kycSubmitFields = z.object({ type: z.enum(CUSTOMER_KYC_TYPES), number: z.string().trim().min(2).max(30) });

export const kycReviewBody = z.object({ status: z.enum(['VERIFIED', 'REJECTED']), note: z.string().trim().max(300).optional() });
export type KycReviewBody = z.infer<typeof kycReviewBody>;

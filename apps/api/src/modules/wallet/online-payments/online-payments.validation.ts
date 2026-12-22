import { z } from 'zod';

const MIN = Number(process.env.ONLINE_TOPUP_MIN ?? 100);
const MAX = Number(process.env.ONLINE_TOPUP_MAX ?? 500_000);

/** Smallest and largest online top-up (env ONLINE_TOPUP_MIN / ONLINE_TOPUP_MAX). */
export const TOPUP_LIMITS = { min: MIN, max: MAX } as const;

export const topupStartBody = z.object({ amount: z.coerce.number().min(MIN, `Minimum ₹${MIN}`).max(MAX, `Maximum ₹${MAX} at a time`) });
export type TopupStartBody = z.infer<typeof topupStartBody>;

export const topupVerifyBody = z.object({ orderId: z.string().min(5).max(80), paymentId: z.string().min(5).max(80), signature: z.string().min(10).max(200) });
export type TopupVerifyBody = z.infer<typeof topupVerifyBody>;

export const topupFailBody = z.object({ orderId: z.string().min(5).max(80), reason: z.string().max(300).optional() });
export type TopupFailBody = z.infer<typeof topupFailBody>;

export const onlinePaymentListQuery = z.object({ customerId: z.string().optional(), status: z.enum(['CREATED', 'PAID', 'FAILED']).optional() });
export type OnlinePaymentListQuery = z.infer<typeof onlinePaymentListQuery>;

import { z } from 'zod';

/** Shared field rules of the operations pages. */
export const amt = z.coerce.number().min(0).max(100_000_000);
/** Optional trimmed text; an empty string counts as not given. */
export const optStr = (n: number) => z.string().trim().max(n).optional().or(z.literal('').transform(() => undefined));
export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

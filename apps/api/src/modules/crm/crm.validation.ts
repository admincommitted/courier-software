import { z } from 'zod';

/** Shared zod pieces of the CRM inner modules. */
export const str = (max: number) => z.string().trim().max(max);
// '' means clear (null); undefined means not sent, so a PATCH leaves the field alone.
export const optStr = (max: number) =>
  str(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));
export const optEmail = z
  .string()
  .trim()
  .email()
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((v) => (v === '' ? null : v));
/** Query "A,B,C": the listed values that are allowed, or undefined. */
export const csvList = <T extends string>(values: readonly T[]) =>
  z
    .string()
    .optional()
    .transform((s) => (s ? (s.split(',').filter((x) => (values as readonly string[]).includes(x)) as T[]) : undefined));
export const bool = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

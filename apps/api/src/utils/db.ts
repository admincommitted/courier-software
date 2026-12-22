import { Prisma, type DbTx } from '../lib/prisma';

/**
 * Query helpers for MS SQL Server.
 * Text search: SQL Server's default collation ignores case, so a plain `contains` is already case-insensitive
 * (no `mode: 'insensitive'` needed, and Prisma does not accept it on SQL Server).
 */

/** Search a JSON column (stored as text) that holds an address, for a name: matches anywhere in the JSON text. */
export const jsonNameContains = (field: string, term: string): object[] => [{ [field]: { contains: term } }];

/**
 * Text search on one key of a JSON column. The column is text on SQL Server, so this matches the term anywhere
 * in that JSON (the key name is kept in the signature for readability at the call site).
 */
export const jsonKeyContains = (field: string, _key: string, term: string): object => ({ [field]: { contains: term } });

/** Customer settings flag such as billing.autoInvoice, read from the parsed JSON. */
export function settingOn(settings: unknown, path: string[]) {
  let v: unknown = settings;
  for (const k of path) v = v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined;
  return v === true;
}

/**
 * Locks rows until the transaction ends (UPDLOCK, ROWLOCK), so two users cannot change the same shipments
 * or invoices at once. Call it first inside prisma.$transaction.
 */
export async function lockRows(tx: Pick<DbTx, '$queryRaw'>, table: 'Shipment' | 'Invoice', ids: string[]) {
  if (!ids.length) return;
  await tx.$queryRaw(Prisma.sql`SELECT [id] FROM ${Prisma.raw(`[${table}]`)} WITH (UPDLOCK, ROWLOCK) WHERE [id] IN (${Prisma.join(ids)})`);
}

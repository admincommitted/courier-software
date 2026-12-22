import { PrismaMssql } from '@prisma/adapter-mssql';
import { databaseConfig } from '../config/database';
import { PrismaClient } from '../generated/prisma/client';
import { JSON_FIELDS } from './jsonFields';

/**
 * The one database client of the API (MS SQL Server through the mssql driver adapter).
 *
 * SQL Server has no Json column type, so JSON is kept as NVarChar(Max) text (see src/lib/jsonFields.ts).
 * Reading: the `result` extension below parses those columns, also in nested include/select.
 * Writing: pass `toJson(value)` (or the plain JSON string) for those columns.
 */

/** Value of a JSON column as read from the database: any JSON value. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonValue = any;

export function parseJson(text: string | null | undefined): JsonValue {
  if (text === null || text === undefined || text === '') return text ?? null;
  try {
    return JSON.parse(text);
  } catch {
    return text; // not JSON (old or hand-edited value): give back the text as it is
  }
}

/** Value to store in a JSON column. `undefined` stays undefined so a PATCH leaves the column alone. */
export function toJson<T>(value: T): T extends undefined ? undefined : string {
  return (value === undefined ? undefined : JSON.stringify(value ?? null)) as T extends undefined ? undefined : string;
}

type Models = typeof JSON_FIELDS;
type JsonComputed<F extends string> = {
  [K in F]: { needs: { [P in K]: true }; compute: (row: { [P in K]: string | null }) => JsonValue };
};
type JsonResult = { [M in keyof Models]: JsonComputed<Models[M][number]> };

const jsonResult = Object.fromEntries(
  Object.entries(JSON_FIELDS).map(([model, fields]) => [
    model,
    Object.fromEntries(
      fields.map((field) => [field, { needs: { [field]: true }, compute: (row: Record<string, string | null>) => parseJson(row[field]) }]),
    ),
  ]),
) as unknown as JsonResult;

function createClient() {
  const adapter = new PrismaMssql(databaseConfig());
  return new PrismaClient({ adapter }).$extends({ result: jsonResult });
}

export type DbClient = ReturnType<typeof createClient>;
/** Client inside prisma.$transaction(async (tx) => ...). */
export type DbTx = Parameters<Parameters<DbClient['$transaction']>[0]>[0];

// one client per process (tsx watch reloads keep it on globalThis instead of opening new pools)
const globalForPrisma = globalThis as unknown as { prisma?: DbClient };
export const prisma: DbClient = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export { Prisma } from '../generated/prisma/client';

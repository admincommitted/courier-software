import type { config as MssqlConfig } from 'mssql';

/**
 * MS SQL Server settings from .env (same keys as docuflow): DB_HOST, DB_PORT, DB_INSTANCE_NAME,
 * DB_NAME, DB_USER, DB_PASSWORD, DB_ENCRYPT. Kept free of other imports: prisma.config.ts loads it too.
 */
const read = (key: string, fallback = '') => process.env[key]?.trim() || fallback;

export function databaseConfig(): MssqlConfig {
  const instanceName = read('DB_INSTANCE_NAME') || undefined;
  return {
    server: read('DB_HOST', 'localhost'),
    port: instanceName ? undefined : Number(read('DB_PORT', '1433')),
    database: read('DB_NAME', 'Courier360'),
    user: read('DB_USER'),
    password: read('DB_PASSWORD'),
    pool: { max: Number(read('DB_POOL_MAX', '20')), min: 0, idleTimeoutMillis: 30_000 },
    options: {
      instanceName,
      encrypt: read('DB_ENCRYPT', 'false') === 'true',
      trustServerCertificate: true,
    },
  };
}

/** Connection string for the Prisma CLI (migrate, studio). Values are wrapped in {} so ; and = in a password are safe. */
export function databaseUrl(): string {
  const c = databaseConfig();
  const wrap = (v: string | undefined) => `{${String(v ?? '').replace(/}/g, '}}')}}`;
  const host = c.options?.instanceName ? `${c.server}\\${c.options.instanceName}` : `${c.server}:${c.port}`;
  return (
    `sqlserver://${host};database=${wrap(c.database)};user=${wrap(c.user)};password=${wrap(c.password)};` +
    `encrypt=${c.options?.encrypt ? 'true' : 'false'};trustServerCertificate=true`
  );
}

/** "localhost:1433/Courier360" for logs (no user or password). */
export const databaseLabel = () => {
  const c = databaseConfig();
  return `${c.server}${c.options?.instanceName ? '\\' + c.options.instanceName : ':' + c.port}/${c.database}`;
};

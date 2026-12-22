import { createServer } from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { databaseLabel } from './config/database';
import { logger } from './core/logger';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs';
import { prisma } from './lib/prisma';

const DB_RETRY_MS = 15_000; // SQL Server can start later than the API when the PC switches on
const SHUTDOWN_TIMEOUT_MS = 10_000;

process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'Unhandled promise rejection'));
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception, stopping');
  process.exit(1);
});

/** The API starts even when the database is not up yet; requests fail with 500 until it is, and this retries. */
async function connectDatabase() {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    logger.info(`MS SQL connected: ${databaseLabel()}`);
    startBackgroundJobs();
  } catch (err) {
    logger.warn({ err: (err as Error).message }, `Database not reachable (${databaseLabel()}), trying again in ${DB_RETRY_MS / 1000} s`);
    setTimeout(connectDatabase, DB_RETRY_MS);
  }
}

function start() {
  const server = createServer(createApp());
  server.on('error', (err: NodeJS.ErrnoException) => {
    logger.fatal(err.code === 'EADDRINUSE' ? `Port ${env.port} is already in use. Close the other app or change PORT in .env.` : err.message);
    process.exit(1);
  });
  server.listen(env.port, () => logger.info(`API listening on http://localhost:${env.port}/api`));
  void connectDatabase();

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal}: shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close();
    await stopBackgroundJobs();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start();

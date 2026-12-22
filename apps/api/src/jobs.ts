import { childLogger } from './core/logger';
import { startAutoInvoiceJob } from './modules/billing/billing.service';
import { startNotificationsJob } from './modules/notifications/notifications.service';
import { startTrackingSyncJob } from './modules/tracking/tracking.service';

/**
 * Background work that runs inside the API process (tracking sync, alerts...). Each module exports a start
 * function that returns a stop function; server.ts starts them after the database is connected and stops them
 * on shutdown. Add a module's job to JOBS.
 */
type Job = { name: string; start: () => (() => void | Promise<void>) | void };

const JOBS: Job[] = [
  { name: 'notifications', start: startNotificationsJob },
  { name: 'tracking-sync', start: startTrackingSyncJob },
  { name: 'auto-invoice', start: startAutoInvoiceJob },
];

const log = childLogger('jobs');
const stops: (() => void | Promise<void>)[] = [];

export function startBackgroundJobs() {
  if (process.env.DISABLE_JOBS === '1') return log.info('Background jobs are off (DISABLE_JOBS=1)');
  for (const job of JOBS) {
    try {
      const stop = job.start();
      if (stop) stops.push(stop);
      log.info({ job: job.name }, 'Started');
    } catch (err) {
      log.error({ err, job: job.name }, 'Could not start');
    }
  }
}

export async function stopBackgroundJobs() {
  await Promise.allSettled(stops.map((stop) => stop()));
}

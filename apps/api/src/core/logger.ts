import pino from 'pino';
import { env } from '../config/env';

/**
 * The one logger of the API (pino: JSON lines in production, readable colours in development).
 *   logger.info({ awb }, 'Booked')         logger.error({ err }, 'Carrier call failed')
 * For one part of the app use a child: const log = logger.child({ module: 'tracking' }).
 * Secrets are never written: the paths below are replaced with "[redacted]".
 */
export const logger = pino({
  level: env.logLevel,
  base: { app: 'courier-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash', '*.token', '*.accessToken', '*.secret'],
    censor: '[redacted]',
  },
  transport: env.isProduction ? undefined : { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname,app' } },
});

export const childLogger = (module: string) => logger.child({ module });

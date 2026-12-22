import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { authenticate } from './middlewares/auth.middleware';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware';
import { requestLogger } from './middlewares/requestLogger.middleware';
import { createProtectedRouter, createPublicRouter } from './routes';

/** The Express app: security headers, CORS, gzip, JSON body, request log, routes, then 404 and the error handler. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // a JSON API: no CSP needed; files (labels, PODs) are opened from the web app's origin
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.corsOrigins, exposedHeaders: ['Content-Disposition', 'X-Request-Id'] }));
  app.use(compression());
  app.use(requestLogger);
  // raw bytes kept for payment webhook signatures
  app.use(express.json({ limit: env.bodyLimit, verify: (req, _res, buf) => ((req as express.Request).rawBody = buf) }));
  app.use(express.urlencoded({ limit: env.bodyLimit, extended: true }));
  app.use((req, _res, next) => {
    req.valid = {};
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api', createPublicRouter());
  app.use('/api', authenticate, createProtectedRouter());
  app.use('/api', notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

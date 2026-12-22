import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { ApiError, HttpStatus } from '../core/http';
import { logger } from '../core/logger';
import { Prisma } from '../lib/prisma';

type Answer = { status: number; body: Record<string, unknown> };
const answer = (status: number, message: string, extra?: Record<string, unknown>): Answer => ({ status, body: { statusCode: status, message, ...extra } });

/** Database errors a user can fix get a clear 4xx; the rest are logged and answered as 500. */
function prismaAnswer(e: Prisma.PrismaClientKnownRequestError): Answer | null {
  switch (e.code) {
    case 'P2002': {
      const target = (e.meta?.target as string[] | string | undefined) ?? 'unique value';
      return answer(HttpStatus.CONFLICT, `Already exists (${Array.isArray(target) ? target.join(', ') : target})`);
    }
    case 'P2025':
      return answer(HttpStatus.NOT_FOUND, 'Record not found');
    case 'P2003':
      return answer(HttpStatus.BAD_REQUEST, 'Linked record not found or still in use');
    default:
      return null;
  }
}

function toAnswer(err: unknown): Answer | null {
  if (err instanceof ApiError) return { status: err.statusCode, body: err.toBody() };
  if (err instanceof ZodError)
    return answer(HttpStatus.BAD_REQUEST, 'Validation failed', { errors: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  if (err instanceof Prisma.PrismaClientKnownRequestError) return prismaAnswer(err);
  if (err instanceof MulterError)
    return answer(err.code === 'LIMIT_FILE_SIZE' ? HttpStatus.PAYLOAD_TOO_LARGE : HttpStatus.BAD_REQUEST, err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message);
  // body-parser: bad JSON or too large
  const status = (err as { status?: number; type?: string })?.status;
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) return answer(status, 'The data sent is too large');
  if (status === HttpStatus.BAD_REQUEST && (err as { type?: string }).type === 'entity.parse.failed') return answer(status, 'The data sent is not valid JSON');
  return null;
}

/** The last middleware: every error ends here as one JSON answer. Internal details are only logged. */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const known = toAnswer(err);
  if (known) {
    if (known.status >= 500) req.log?.error({ err }, 'Request failed');
    return res.status(known.status).json(known.body);
  }
  (req.log ?? logger).error({ err, reqId: req.id }, `Unhandled error on ${req.method} ${req.originalUrl.split('?')[0]}`);
  res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    message: `Something went wrong (ref ${String(req.id).slice(0, 8)}). If it repeats, tell the admin this reference.`,
  });
};

/** Any /api path no route answered. */
export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(HttpStatus.NOT_FOUND).json({ statusCode: HttpStatus.NOT_FOUND, message: `Cannot ${req.method} ${req.originalUrl.split('?')[0]}` });
};

import { HttpStatus, HttpStatusCode } from './httpStatus';

/** Extra fields sent with the error, e.g. { errors: [{ path, message }] } for field errors, or { code, existing }. */
export type ErrorExtra = Record<string, unknown>;

/**
 * Errors a service, controller or middleware throws on purpose. The error middleware answers them as
 *   { statusCode, message, ...extra }
 * (the same body the web app has always read: `message`, and `errors` for field errors).
 */
export class ApiError extends Error {
  readonly isOperational = true;

  constructor(
    readonly statusCode: HttpStatusCode,
    message: string,
    readonly extra?: ErrorExtra,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = new.target.name;
  }

  toBody() {
    return { statusCode: this.statusCode, message: this.message, ...this.extra };
  }
}

export class BadRequestError extends ApiError {
  constructor(message = 'Bad request', extra?: ErrorExtra) {
    super(HttpStatus.BAD_REQUEST, message, extra);
  }
}

/** 400 with one message per field: { message: 'Validation failed', errors: [{ path, message }] }. */
export class ValidationError extends BadRequestError {
  constructor(readonly errors: { path: string; message: string }[], message = 'Validation failed') {
    super(message, { errors });
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Login required', extra?: ErrorExtra) {
    super(HttpStatus.UNAUTHORIZED, message, extra);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = 'You do not have permission to do this', extra?: ErrorExtra) {
    super(HttpStatus.FORBIDDEN, message, extra);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'Not found', extra?: ErrorExtra) {
    super(HttpStatus.NOT_FOUND, message, extra);
  }
}

export class ConflictError extends ApiError {
  constructor(message = 'Already exists', extra?: ErrorExtra) {
    super(HttpStatus.CONFLICT, message, extra);
  }
}

export class UnprocessableEntityError extends ApiError {
  constructor(message = 'Cannot be processed', extra?: ErrorExtra) {
    super(HttpStatus.UNPROCESSABLE_ENTITY, message, extra);
  }
}

export class TooManyRequestsError extends ApiError {
  constructor(message = 'Too many requests, try again shortly', extra?: ErrorExtra) {
    super(HttpStatus.TOO_MANY_REQUESTS, message, extra);
  }
}

/** A carrier, gateway or other outside service failed. */
export class BadGatewayError extends ApiError {
  constructor(message = 'The outside service did not answer correctly', extra?: ErrorExtra) {
    super(HttpStatus.BAD_GATEWAY, message, extra);
  }
}

export class ServiceUnavailableError extends ApiError {
  constructor(message = 'Service unavailable, try again shortly', extra?: ErrorExtra) {
    super(HttpStatus.SERVICE_UNAVAILABLE, message, extra);
  }
}

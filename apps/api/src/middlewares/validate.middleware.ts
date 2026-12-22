import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };
const PARTS = ['params', 'query', 'body'] as const;

/**
 * Checks the request with zod before the controller runs; the parsed values are in req.valid.
 *   router.post('/', validate({ body: createUserBody }), controller.create)
 *   // controller: const body = req.valid.body as CreateUserBody;
 * A bad request ends in the error middleware as 400 { message: 'Validation failed', errors: [{ path, message }] }.
 */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    req.valid ??= {};
    for (const part of PARTS) {
      const schema = schemas[part];
      if (schema) req.valid[part] = schema.parse(req[part] ?? {});
    }
    next();
  };

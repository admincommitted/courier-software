import type { AuthUser } from '../modules/auth/auth.types';

declare global {
  namespace Express {
    interface Request {
      /** Set by authenticate (middlewares/auth.middleware.ts). Use authUser(req) in handlers behind it. */
      user?: AuthUser;
      /** Parsed by validate() (middlewares/validate.middleware.ts): the zod output of body / query / params. */
      valid: { body?: unknown; query?: unknown; params?: unknown };
      /** Raw request bytes, for payment webhook signatures. */
      rawBody?: Buffer;
    }
  }
}

export {};

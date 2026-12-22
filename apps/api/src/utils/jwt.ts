import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface TokenPayload {
  sub: string;
}

/** Login token for a user id (expires after JWT_EXPIRES_IN). */
export function signToken(payload: TokenPayload, expiresIn = env.jwtExpiresIn): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: expiresIn as SignOptions['expiresIn'] });
}

/** The payload of a valid token; throws when it is wrong or expired. */
export function verifyToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, env.jwtSecret);
  if (typeof decoded === 'string' || typeof decoded.sub !== 'string') throw new Error('Bad token payload');
  return { sub: decoded.sub };
}

import 'dotenv/config';
import { z } from 'zod';

/**
 * Settings read once at start and checked with zod: a missing or wrong value stops the API with a clear message
 * instead of failing later on the first request. Database keys are read in config/database.ts.
 * Carrier, alert, payment and e-invoice keys are read by their own modules (see .env.example).
 */
const list = z.string().transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  CORS_ORIGINS: list.default(['http://localhost:3000']),
  BODY_LIMIT: z.string().default('10mb'),
  UPLOAD_DIR: z.string().default('./uploads'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  // the logger itself needs these settings, so this one message goes to the console
  console.error(`Invalid settings in .env:\n${problems}`);
  process.exit(1);
}

const e = parsed.data;
export const env = {
  nodeEnv: e.NODE_ENV,
  isProduction: e.NODE_ENV === 'production',
  port: e.PORT,
  logLevel: e.LOG_LEVEL,
  jwtSecret: e.JWT_SECRET,
  jwtExpiresIn: e.JWT_EXPIRES_IN,
  corsOrigins: e.CORS_ORIGINS,
  bodyLimit: e.BODY_LIMIT,
  uploadDir: e.UPLOAD_DIR,
} as const;

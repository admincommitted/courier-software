import { z } from 'zod';

/**
 * Like schema.partial(), but fields left out stay out. (Zod 4's .partial() still fills
 * .default() values, so a PATCH of one field would reset every defaulted field.)
 */
export function patchOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>): ReturnType<z.ZodObject<S>['partial']> {
  const shape: Record<string, z.ZodType> = {};
  for (const [k, v] of Object.entries(schema.shape)) {
    const inner = v instanceof z.ZodDefault ? (v.removeDefault() as z.ZodType) : (v as z.ZodType);
    shape[k] = inner.optional();
  }
  return z.object(shape) as unknown as ReturnType<z.ZodObject<S>['partial']>;
}

/** Route param ":id" (any non-empty id). */
export const idParams = z.object({ id: z.string().min(1) });

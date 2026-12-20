import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Validates untrusted input; anything not described by the schema is dropped. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `${issue.path.join('.') || 'input'}: ${issue.message}`);
  }
  return result.data;
}

/** Ids are UUID strings (kept from the previous database so existing ids stay valid). */
export const objectId = z.string().uuid('Invalid id');
export const dateKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Not a real date');
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:mm');
export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(72)
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'Include letters and numbers');

export function idParam(value: unknown): string {
  return parse(objectId, value);
}

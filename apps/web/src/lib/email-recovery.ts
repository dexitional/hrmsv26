import { z } from 'zod'

export const recoveryIdentitySchema = z
  .object({
    staffNo: z
      .string()
      .trim()
      .regex(/^\d{1,10}$/, 'Enter your staff number.')
      .refine((value) => Number(value) > 0 && Number(value) <= 2147483647, 'Enter a valid staff number.'),
    email: z.string().trim().toLowerCase().email('Enter your institutional email.').max(254),
  })
  .strict()
export const recoveryVerifySchema = z
  .object({
    challenge: z.string().regex(/^[a-f0-9]{64}$/),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the six-digit code sent to your registered phone.'),
  })
  .strict()
export const recoveryPasswordSchema = z
  .object({
    grant: z.string().regex(/^[a-f0-9]{64}$/),
    password: z
      .string()
      .min(12, 'Use at least 12 characters.')
      .max(100, 'Use at most 100 characters.')
      .regex(/^[\x20-\x7e]+$/, 'Use letters, numbers, spaces and standard punctuation.')
      .refine((value) => value.trim().length >= 12, 'Use at least 12 non-padding characters.'),
    confirm: z.string().max(100),
    acknowledged: z.literal(true, { error: 'Confirm that this changes your institutional email password.' }),
  })
  .strict()
  .refine((value) => value.password === value.confirm, { message: 'Passwords do not match.', path: ['confirm'] })

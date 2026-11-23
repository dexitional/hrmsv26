import { z } from 'zod'

export const CONTACT_CORRECTION_FIELDS = ['Phone number', 'Personal email address'] as const
export function contactCorrectionColumn(field: string | null | undefined): 'phone' | 'email' | null {
  return field === 'Phone number' ? 'phone' : field === 'Personal email address' ? 'email' : null
}
export const correctedPhoneSchema = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?[\d ()-]+$/, 'Enter a valid phone number')
  .refine((v) => v.replace(/\D/g, '').length >= 9 && v.replace(/\D/g, '').length <= 15, 'Enter a valid phone number')
export const correctedEmailSchema = z.string().trim().toLowerCase().email('Enter a valid personal email').max(150)
export const applyContactCorrectionSchema = z
  .object({
    verified: z.literal(true, { error: 'Confirm that you have verified the staff member and supporting evidence' }),
    response: z.string().trim().min(10, 'Describe how you verified this correction (at least 10 characters)').max(5000),
  })
  .strict()

import { z } from 'zod'

export const staffDeleteSchema = z.strictObject({
  confirmation: z.string().trim().regex(/^\d+$/, 'Type the staff number to confirm'),
  reason: z.string().trim().min(3, 'Enter a reason for deleting this staff member').max(2000),
  acknowledged: z.literal(true, { error: 'Confirm that you understand the effect of this deletion' }),
})

export type StaffDeleteInput = z.infer<typeof staffDeleteSchema>

import { z } from 'zod'

export const STAFF_EXIT_TYPES = [
  { value: 'RETIRED', label: 'Retirement' },
  { value: 'ABSENCE', label: 'Leave of absence' },
  { value: 'SECONDMENT', label: 'Secondment' },
  { value: 'RESIGNED', label: 'Resignation' },
  { value: 'DISMISSED', label: 'Dismissal' },
  { value: 'DEAD', label: 'Death' },
  { value: 'CONTRACT', label: 'Post-contract' },
  { value: 'PERMANENT', label: 'Permanent' },
  { value: 'TEMPORAL', label: 'Temporal' },
] as const

export const staffExitSchema = z.strictObject({
  staffNo: z.number().int().positive('Select a staff member'),
  exitDate: z.iso.date('Choose a valid exit date').refine((value) => value >= '1000-01-01', 'Choose a valid exit date'),
  exitRemark: z.string().trim().min(1, 'Enter an exit reason').max(2000, 'Use at most 2,000 characters'),
  staffStatus: z.enum(
    STAFF_EXIT_TYPES.map((type) => type.value),
    { error: 'Choose an exit type' },
  ),
})

export type StaffExitInput = z.infer<typeof staffExitSchema>

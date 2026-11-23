export function relativeAliveStatus(value: unknown): 'Alive' | 'Deceased' | 'Not recorded' {
  if (value === '1' || value === 1 || value === true) return 'Alive'
  if (value === '0' || value === 0 || value === false) return 'Deceased'
  return 'Not recorded'
}

export interface RelativeMedicalPass {
  relative: { id: number; name: string; code: string; relation: string | null; dob: string | null; gender: string | null }
  staff: { staffNo: number; name: string }
  generatedAt: string
}

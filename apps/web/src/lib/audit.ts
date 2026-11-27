import { z } from 'zod'

export const LOGIN_METHODS: Record<string, string> = {
  password: 'Password',
  google: 'Google',
  code: 'One-time code',
  admin: 'From admin',
  portal: 'From staff portal',
  switch: 'Switched access',
  session: 'Existing session',
  dev: 'Development',
}
export const AUDIT_ACTIONS: Record<string, string> = {
  login: 'Login',
  login_failed: 'Failed login',
  logout: 'Logout',
  switch: 'Switch access',
  end_service: 'End of service',
  create: 'Create',
  update: 'Update',
  delete: 'Delete',
  merge: 'Merge',
  warning: 'Warning',
  import: 'Import',
  export: 'Export',
}
export const auditFilterSchema = z
  .object({
    q: z.string().trim().max(190).optional(),
    view: z.enum(['all', 'logins', 'exits']).default('all'),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    audience: z.enum(['', 'staff', 'admin']).optional(),
    outcome: z.enum(['', 'success', 'failure']).optional(),
    method: z.enum(['', 'password', 'google', 'code', 'admin', 'portal', 'switch', 'dev', 'session']).optional(),
    entity: z.string().max(40).optional(),
    action: z.string().max(30).optional(),
    staffNo: z.coerce.number().int().positive().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: 'Start date must be on or before end date',
    path: ['from'],
  })

export type AuditFilters = z.infer<typeof auditFilterSchema>
export type AuditAnalytics = {
  totals: { events: number; successful: number; failed: number; staff: number; exits: number; switched: number }
  daily: Array<{ day: string; successful: number; failed: number; events: number }>
  methods: Array<{ method: string; count: number }>
  hours: Array<{ weekday: number; hour: number; count: number }>
  people: Array<{ staffNo: number; fullName: string; count: number; lastLogin: string }>
}

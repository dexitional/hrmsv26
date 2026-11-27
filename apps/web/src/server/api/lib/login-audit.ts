import type { Context, Next } from 'hono'
import { exec, one, withTransaction } from './db'
import { clientIp } from './rate-limit'

export type LoginMethod = 'password' | 'google' | 'code' | 'admin' | 'portal' | 'dev' | 'switch' | 'session'
export type LoginEvent = {
  audience: 'admin' | 'staff'
  method: LoginMethod
  outcome: 'success' | 'failure'
  userId?: number | null
  staffNo?: number | null
  reason?: string
  logout?: boolean
}

/** No credentials, codes, OAuth payloads or submitted identifiers enter the audit. */
export async function recordLogin(event: LoginEvent, ip: string) {
  return withTransaction(async (conn) => {
    const account = event.userId
      ? await one<{ staffNo: number | null }>('SELECT staff_no FROM hrms_users WHERE id = ?', [event.userId], conn)
      : null
    const staffNo = event.staffNo ?? account?.staffNo ?? null
    const switched = ['switch', 'admin', 'portal'].includes(event.method)
    const action = event.logout
      ? 'logout'
      : event.outcome === 'failure'
        ? 'login_failed'
        : switched
          ? 'switch'
          : 'login'
    let legacyId: number | null = null
    if (event.audience === 'staff' && event.outcome === 'success' && !event.logout && staffNo) {
      const result = await exec(
        'INSERT INTO hrms_staff_logins (staff_no, method, ip) VALUES (?, ?, ?)',
        [staffNo, event.method, ip.slice(0, 64)],
        conn,
      )
      legacyId = result.insertId
    }
    const summary = `${event.audience === 'staff' ? 'Staff portal' : 'Admin'} ${action.replaceAll('_', ' ')} via ${event.method}${staffNo ? ` for staff ${staffNo}` : ''}${event.reason ? `: ${event.reason}` : ''}`
    await exec(
      `INSERT INTO hrms_audit_logs
      (user_id, action, entity, entity_id, summary, ip, staff_no, audience, method, outcome, staff_login_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        event.userId ?? null,
        action,
        `${event.audience}_login`,
        event.audience === 'staff' ? staffNo : (event.userId ?? null),
        summary.slice(0, 500),
        ip.slice(0, 64),
        staffNo,
        event.audience,
        event.method,
        event.outcome,
        legacyId,
      ],
      conn,
    )
  })
}

const recorded = new WeakSet<Context>()
export async function loginAudit(c: Context, event: LoginEvent) {
  await recordLogin(event, clientIp(c))
  recorded.add(c)
}

/** Include rejected/limited requests without reading or recording their payload. */
export function trackLoginAttempt(audience: LoginEvent['audience'], method: LoginMethod) {
  return async (c: Context, next: Next) => {
    await next()
    if (!recorded.has(c) && c.res.status >= 400 && c.res.status < 500)
      await loginAudit(c, {
        audience,
        method,
        outcome: 'failure',
        reason: c.res.status === 429 ? 'Rate limited' : 'Invalid sign-in request',
      })
  }
}

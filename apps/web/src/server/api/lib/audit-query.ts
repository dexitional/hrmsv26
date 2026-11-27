import { auditFilterSchema } from '#/lib/audit'
import { AUDIT_ALL_ROLES, can } from '#/lib/permissions'
import type { SessionUser } from '#/server/session-core'
import { like, rows, scalar, one } from './db'
import { AppError } from './errors'
import { nameSql } from './hr'

const LOGIN = "a.action IN ('login', 'login_failed')"
const STAFF = `COALESCE(a.staff_no, CASE WHEN a.entity IN ('staff', 'dob', 'email_recovery', 'institutional_email_password', 'payslip_pin', 'xpay_password') THEN a.entity_id ELSE u.staff_no END)`

export function auditQuery(user: SessionUser, query: unknown) {
  if (!can(user.role, 'audit', 'view')) throw new AppError('You do not have access to activity logs.', 403)
  const parsed = auditFilterSchema.safeParse(query)
  if (!parsed.success) throw new AppError(parsed.error.issues[0]!.message, 422)
  const q = parsed.data
  const to = q.to ?? new Date().toISOString().slice(0, 10)
  const from = q.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10)
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  if (days < 0 || days > 365)
    throw new AppError('Choose a date range of up to 366 days, with the start before the end.', 422)
  const where = ['a.created_at >= ?', 'a.created_at < DATE_ADD(?, INTERVAL 1 DAY)']
  const params: Array<unknown> = [from, to]
  if (!AUDIT_ALL_ROLES.includes(user.role)) {
    where.push('a.user_id = ?')
    params.push(user.id)
  }
  if (q.view === 'logins') where.push("a.entity IN ('staff_login', 'admin_login')")
  if (q.view === 'exits') where.push("a.action = 'end_service'")
  for (const key of ['entity', 'action', 'audience', 'method', 'outcome'] as const) {
    if (q[key]) {
      where.push(`a.${key} = ?`)
      params.push(q[key])
    }
  }
  if (q.staffNo) {
    where.push(`${STAFF} = ?`)
    params.push(q.staffNo)
  }
  if (q.q) {
    where.push(
      `(a.summary LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR ${nameSql()} LIKE ? OR s.ucc_mail LIKE ? OR ${STAFF} = ?)`,
    )
    params.push(...Array(5).fill(like(q.q)), /^\d+$/.test(q.q) ? Number(q.q) : -1)
  }
  const fromSql = `FROM hrms_audit_logs a LEFT JOIN hrms_users u ON u.id = a.user_id
    LEFT JOIN staff s ON s.staff_no = ${STAFF} WHERE ${where.join(' AND ')}`
  return { q, from, to, fromSql, params }
}

export async function listAudit(user: SessionUser, query: unknown) {
  const { q, fromSql, params } = auditQuery(user, query)
  const [data, total] = await Promise.all([
    rows(
      `SELECT a.*, ${STAFF} AS subject_staff_no, ${nameSql()} AS full_name, s.ucc_mail,
      u.full_name AS user_name, u.role AS user_role, u.email AS user_email
      ${fromSql} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    ),
    scalar(`SELECT COUNT(*) ${fromSql}`, params),
  ])
  return { data, total, page: q.page, pageSize: q.pageSize }
}

export async function auditAnalytics(user: SessionUser, query: unknown) {
  const { from, to, fromSql, params } = auditQuery(user, query)
  const [totals, dailyRows, methods, hours, people] = await Promise.all([
    one(
      `SELECT COUNT(*) AS events, COALESCE(SUM(a.action = 'login'), 0) AS successful,
      COALESCE(SUM(a.action = 'login_failed'), 0) AS failed,
      COUNT(DISTINCT CASE WHEN a.action = 'login' THEN ${STAFF} END) AS staff,
      COALESCE(SUM(a.action = 'end_service'), 0) AS exits,
      COALESCE(SUM(a.action = 'switch'), 0) AS switched ${fromSql}`,
      params,
    ),
    rows<{ day: string; successful: number; failed: number; events: number }>(
      `SELECT DATE_FORMAT(a.created_at, '%Y-%m-%d') AS day,
      SUM(a.action = 'login') AS successful, SUM(a.action = 'login_failed') AS failed, COUNT(*) AS events
      ${fromSql} GROUP BY day ORDER BY day`,
      params,
    ),
    rows(`SELECT a.method, COUNT(*) AS count ${fromSql} AND ${LOGIN} GROUP BY a.method ORDER BY count DESC`, params),
    rows(
      `SELECT WEEKDAY(a.created_at) AS weekday, HOUR(a.created_at) AS hour, COUNT(*) AS count
      ${fromSql} AND ${LOGIN} GROUP BY weekday, hour ORDER BY weekday, hour`,
      params,
    ),
    rows(
      `SELECT ${STAFF} AS staff_no, MAX(${nameSql()}) AS full_name, COUNT(*) AS count, MAX(a.created_at) AS last_login
      ${fromSql} AND a.action = 'login' AND ${STAFF} IS NOT NULL GROUP BY ${STAFF} ORDER BY count DESC, staff_no LIMIT 8`,
      params,
    ),
  ])
  const daily = []
  const byDay = new Map(dailyRows.map((r) => [r.day, r]))
  for (let day = Date.parse(`${from}T00:00:00Z`); day <= Date.parse(`${to}T00:00:00Z`); day += 86_400_000) {
    const key = new Date(day).toISOString().slice(0, 10)
    daily.push(byDay.get(key) ?? { day: key, successful: 0, failed: 0, events: 0 })
  }
  return { totals, daily, methods, hours, people }
}

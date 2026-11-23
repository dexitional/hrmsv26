// Staff portal access: the signed-in staff member, and what a head may see.
//
// Who a head manages comes from the legacy data:
//   - Team: everyone placed in the units they head or deputise, and in every
//     unit beneath them. Academic units point up three ways: parent_id (often
//     the college), faculty_id (the dean's office) and college_id, so a dean
//     sees the faculty's departments and a provost the whole college.
//   - Leave approval: staff placed directly in those units, the heads and
//     deputies of the units that report to them (a unit reports to its
//     faculty when it has one, otherwise to its parent — so a dean approves
//     the heads of department), and anyone a leave_approver rule names (by
//     designation or staff number). Never their own leave.
import type { Context, Next } from 'hono'
import { getCookie } from 'hono/cookie'
import { PORTAL_COOKIE } from '#/server/portal-session'
import { portalUserFromToken } from '#/server/portal-session-core'
import type { PortalUser } from '#/server/portal-session-core'
import { rows } from './db'
import { AppError } from './errors'
import { ACTIVE_IN } from './hr'

declare module 'hono' {
  interface ContextVariableMap {
    staff: PortalUser
  }
}

export async function portalUser(c: Context): Promise<PortalUser | null> {
  return portalUserFromToken(getCookie(c, PORTAL_COOKIE))
}

export async function requireStaffUser(c: Context, next: Next) {
  const staff = await portalUser(c)
  if (!staff) throw new AppError('Please sign in to the staff portal.', 401)
  c.set('staff', staff)
  await next()
}

export async function requireManager(c: Context, next: Next) {
  const staff = await portalUser(c)
  if (!staff) throw new AppError('Please sign in to the staff portal.', 401)
  if (!staff.isManager) throw new AppError('This is for heads of units and approvers.', 403)
  c.set('staff', staff)
  await next()
}

const marks = (list: Array<unknown>) => list.map(() => '?').join(', ')

/** The units a head heads or deputises. */
export const headedUnits = (staff: PortalUser) => staff.heads.map((h) => h.unitId)

/** Those units and every unit beneath them. */
export async function teamUnits(staff: PortalUser): Promise<Array<number>> {
  const units = headedUnits(staff)
  if (!units.length) return []
  const found = await rows<{ id: number }>(
    `WITH RECURSIVE tree AS (
       SELECT id FROM unit WHERE id IN (${marks(units)})
       UNION
       SELECT u.id FROM unit u JOIN tree t ON (u.parent_id = t.id OR u.faculty_id = t.id OR u.college_id = t.id) AND u.id <> t.id
        WHERE u.active = '1'
     ) SELECT id FROM tree`,
    units,
  )
  return found.map((r) => r.id)
}

/** Staff numbers whose leave this person approves at the head stage. */
export async function leaveApprovees(staff: PortalUser): Promise<Array<number>> {
  const units = headedUnits(staff)
  const out = new Set<number>()
  if (units.length) {
    const direct = await rows<{ staffNo: number }>(
      `SELECT s.staff_no FROM staff s LEFT JOIN promotion cp ON cp.id = s.promo_id
        WHERE COALESCE(cp.unit_id, s.unit_id) IN (${marks(units)}) AND s.staff_status IN ${ACTIVE_IN} AND COALESCE(s.flag_delete, 0) = 0`,
      units,
    )
    for (const r of direct) out.add(r.staffNo)
    // The unit each unit reports to: its faculty (dean's office), else its parent.
    const reportsTo = 'COALESCE(NULLIF(faculty_id, id), NULLIF(parent_id, id))'
    const subHeads = await rows<{ staffNo: number }>(
      `SELECT unit_head AS staff_no FROM unit WHERE active = '1' AND ${reportsTo} IN (${marks(units)}) AND unit_head IS NOT NULL
       UNION SELECT unit_subhead FROM unit WHERE active = '1' AND ${reportsTo} IN (${marks(units)}) AND unit_subhead IS NOT NULL`,
      [...units, ...units],
    )
    for (const r of subHeads) if (r.staffNo) out.add(Number(r.staffNo))
  }
  // Special approvers (legacy leave_approver, Admin → Leave → Special approvers):
  // staff covered by a rule have their leave approved by that rule's approver,
  // not by their head, as the old portal intended.
  const special = await specialApprovers()
  for (const n of [...out]) if (special.get(n) && !special.get(n)!.has(staff.staffNo)) out.delete(n)
  for (const [n, approvers] of special) if (approvers.has(staff.staffNo)) out.add(n)
  out.delete(staff.staffNo)
  return [...out]
}

/**
 * Every active staff member a special-approver rule covers, with the
 * approvers whose rules cover them. Rules name staff numbers, designations
 * (job_id) or units (unit_id) as comma lists.
 */
export async function specialApprovers(onlyRule?: number): Promise<Map<number, Set<number>>> {
  const rules = await rows<{ id: number; field: string; value: string | null; approver: number | null }>(
    `SELECT id, field, value, approver FROM leave_approver WHERE approver IS NOT NULL${onlyRule ? ' AND id = ?' : ''}`,
    onlyRule ? [onlyRule] : [],
  )
  const out = new Map<number, Set<number>>()
  const add = (staffNo: number, approver: number) => {
    if (!staffNo || staffNo === approver) return
    if (!out.has(staffNo)) out.set(staffNo, new Set())
    out.get(staffNo)!.add(approver)
  }
  const ids = (v: string | null) => [...new Set(String(v ?? '').split(',').map(Number).filter((n) => n > 0))]
  for (const rule of rules) {
    const approver = Number(rule.approver)
    const list = ids(rule.value)
    if (!list.length) continue
    if (rule.field === 'staff_no') {
      const active = await rows<{ staffNo: number }>(`SELECT staff_no FROM staff WHERE staff_no IN (${marks(list)}) AND staff_status IN ${ACTIVE_IN} AND COALESCE(flag_delete, 0) = 0`, list)
      for (const r of active) add(Number(r.staffNo), approver)
    } else if (rule.field === 'job_id' || rule.field === 'unit_id') {
      const col = rule.field === 'job_id' ? 'COALESCE(cp.job_id, s.job_id)' : 'COALESCE(cp.unit_id, s.unit_id)'
      const found = await rows<{ staffNo: number }>(
        `SELECT s.staff_no FROM staff s LEFT JOIN promotion cp ON cp.id = s.promo_id
          WHERE ${col} IN (${marks(list)}) AND s.staff_status IN ${ACTIVE_IN} AND COALESCE(s.flag_delete, 0) = 0`,
        list,
      )
      for (const r of found) add(Number(r.staffNo), approver)
    }
  }
  return out
}

/** Everyone in the team (for the staff, promotion, study and appraisal managers). */
export async function teamStaff(staff: PortalUser): Promise<Array<number>> {
  const units = await teamUnits(staff)
  const approvees = await leaveApprovees(staff)
  const out = new Set<number>(approvees)
  if (units.length) {
    const inTeam = await rows<{ staffNo: number }>(
      `SELECT s.staff_no FROM staff s LEFT JOIN promotion cp ON cp.id = s.promo_id
        WHERE COALESCE(cp.unit_id, s.unit_id) IN (${marks(units)}) AND s.staff_status IN ${ACTIVE_IN} AND COALESCE(s.flag_delete, 0) = 0`,
      units,
    )
    for (const r of inTeam) out.add(r.staffNo)
  }
  out.delete(staff.staffNo)
  return [...out]
}

/** "staff_no IN (…)" for a list that may be empty. */
export const inList = (column: string, list: Array<number>) => (list.length ? `${column} IN (${marks(list)})` : '1 = 0')

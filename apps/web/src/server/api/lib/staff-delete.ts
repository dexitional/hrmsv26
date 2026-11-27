import { staffDeleteSchema } from '#/lib/staff-delete'
import { can } from '#/lib/permissions'
import type { SessionUser } from '#/server/session-core'
import { exec, one, withTransaction } from './db'
import { AppError, notFound } from './errors'
import { nameSql } from './hr'

/** Retain linked HR records; the existing deletion flag also prevents portal access. */
export async function deleteStaff(staffNo: number, actor: SessionUser, input: unknown, ip?: string) {
  if (!can(actor.role, 'staff', 'manage')) throw new AppError('You do not have permission to delete staff.', 403)
  if (!Number.isSafeInteger(staffNo) || staffNo <= 0) throw new AppError('Invalid staff number.', 422)
  if (actor.staffNo === staffNo) throw new AppError('You cannot delete your own staff record.', 409)
  const parsed = staffDeleteSchema.safeParse(input)
  if (!parsed.success) throw new AppError(parsed.error.issues[0]!.message, 422)
  if (parsed.data.confirmation !== String(staffNo)) throw new AppError('The confirmation must match the staff number being deleted.', 422)

  return withTransaction(async (conn) => {
    const staff = await one<{ fullName: string; staffStatus: string | null; flagDelete: number | null }>(
      `SELECT ${nameSql()} AS full_name, s.staff_status, s.flag_delete FROM staff s WHERE s.staff_no = ? FOR UPDATE`,
      [staffNo], conn,
    )
    if (!staff) throw notFound('Staff member')
    if (staff.flagDelete) throw new AppError('This staff member has already been deleted.', 409)
    await exec('UPDATE staff SET flag_delete = 1, updated_at = NOW() WHERE staff_no = ?', [staffNo], conn)
    await exec(`INSERT INTO hrms_audit_logs
      (user_id, action, entity, entity_id, summary, staff_no, outcome, details, ip)
      VALUES (?, 'delete', 'staff', ?, ?, ?, 'success', ?, ?)`,
      [actor.id, staffNo, `Deleted staff ${staffNo} (${staff.fullName}). Reason: ${parsed.data.reason}`.slice(0, 500), staffNo,
        JSON.stringify({ kind: 'staff_deletion', staffName: staff.fullName, staffStatus: staff.staffStatus,
          reason: parsed.data.reason, retainedHistory: true }), ip?.slice(0, 64) ?? null], conn)
    return { staffNo, deleted: true }
  })
}

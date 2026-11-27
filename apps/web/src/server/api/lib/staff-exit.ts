import { staffExitSchema } from '#/lib/staff-exit'
import { can } from '#/lib/permissions'
import type { SessionUser } from '#/server/session-core'
import { exec, one, withTransaction } from './db'
import { AppError, notFound } from './errors'

/** Store the legacy end-of-service fields and its audit together. No scheduled status change. */
export async function saveStaffExit(staffNo: number, actor: SessionUser, input: unknown, ip?: string) {
  if (!can(actor.role, 'staff', 'edit')) throw new AppError('You do not have permission to update staff.', 403)
  if (!Number.isSafeInteger(staffNo) || staffNo <= 0) throw new AppError('Invalid staff number.', 422)
  const parsed = staffExitSchema.safeParse(input)
  if (!parsed.success) throw new AppError(parsed.error.issues[0]!.message, 422)
  const data = parsed.data
  if (data.staffNo !== staffNo) throw new AppError('The staff number does not match the selected staff member.', 422)

  return withTransaction(async (conn) => {
    const previous = await one<{ staffStatus: string | null; exitDate: string | null; exitRemark: string | null }>(
      `SELECT staff_status, exit_date, exit_remark FROM staff
       WHERE staff_no = ? AND COALESCE(flag_delete, 0) = 0 FOR UPDATE`,
      [staffNo],
      conn,
    )
    if (!previous) throw notFound('Staff member')
    // Retrying the same submission should not duplicate the activity log.
    if (
      previous.staffStatus === data.staffStatus &&
      previous.exitDate === data.exitDate &&
      previous.exitRemark === data.exitRemark
    )
      return data
    await exec(
      'UPDATE staff SET staff_status = ?, exit_date = ?, exit_remark = ?, updated_at = NOW() WHERE staff_no = ?',
      [data.staffStatus, data.exitDate, data.exitRemark, staffNo],
      conn,
    )
    await exec(
      "INSERT INTO hrms_audit_logs (user_id, action, entity, entity_id, summary, staff_no, outcome, details, ip) VALUES (?, 'end_service', 'staff', ?, ?, ?, 'success', ?, ?)",
      [
        actor.id,
        staffNo,
        `End of service for staff ${staffNo}: ${previous.staffStatus ?? 'No status'} → ${data.staffStatus}; exit date ${previous.exitDate ?? 'not set'} → ${data.exitDate}. Reason: ${data.exitRemark}`.slice(
          0,
          500,
        ),
        staffNo,
        JSON.stringify({
          before: previous,
          after: { staffStatus: data.staffStatus, exitDate: data.exitDate, exitRemark: data.exitRemark },
        }),
        ip?.slice(0, 64) ?? null,
      ],
      conn,
    )
    return data
  })
}

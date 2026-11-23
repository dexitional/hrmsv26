import {
  applyContactCorrectionSchema,
  contactCorrectionColumn,
  correctedEmailSchema,
  correctedPhoneSchema,
} from '#/lib/contact-correction'
import { can } from '#/lib/permissions'
import type { SessionUser } from '#/server/session-core'
import { exec, one, withTransaction } from './db'
import { AppError, notFound } from './errors'

function correctValue(column: 'phone' | 'email', value: unknown) {
  const parsed = (column === 'phone' ? correctedPhoneSchema : correctedEmailSchema).safeParse(value)
  if (!parsed.success) throw new AppError(parsed.error.issues[0]!.message, 422)
  return parsed.data
}

export async function contactCorrectionDetails(staffNo: number, field: string | null, value: string | null) {
  const column = contactCorrectionColumn(field)
  if (!column) return null
  const proposed = correctValue(column, value)
  const staff = await one<{ value: string | null }>(`SELECT ${column} AS value FROM staff WHERE staff_no=?`, [staffNo])
  if (!staff) throw notFound('Staff')
  if ((staff.value ?? '').trim().toLowerCase() === proposed.toLowerCase())
    throw new AppError('This value is already on your staff record.', 422)
  return { currentValue: staff.value ?? '', correctValue: proposed }
}

export async function applyContactCorrection(id: number, actor: SessionUser, input: unknown) {
  if (!can(actor.role, 'staff', 'edit') || !can(actor.role, 'servicedesk', 'edit'))
    throw new AppError('You do not have permission to verify and update staff contacts.', 403)
  const parsed = applyContactCorrectionSchema.safeParse(input)
  if (!parsed.success) throw new AppError(parsed.error.issues[0]!.message, 422)
  return withTransaction(async (conn) => {
    const snapshot = await one<{ staffNo: number }>('SELECT staff_no FROM staff_request WHERE id=?', [id], conn)
    if (!snapshot) throw notFound('Request')
    // Match the staff-first lock order used by password recovery.
    const staff = await one<{ phone: string | null; email: string | null }>(
      'SELECT phone,email FROM staff WHERE staff_no=? FOR UPDATE',
      [snapshot.staffNo],
      conn,
    )
    const request = await one<{
      staffNo: number
      category: string
      dataField: string
      currentValue: string | null
      correctValue: string | null
      attachment: string | null
      status: string
      title: string
    }>('SELECT * FROM staff_request WHERE id=? FOR UPDATE', [id], conn)
    if (!staff || !request || request.staffNo !== snapshot.staffNo) throw notFound('Request')
    const column = contactCorrectionColumn(request.dataField)
    if (request.category !== 'DATA_CORRECTION' || !column)
      throw new AppError('This request is not a phone or personal email correction.', 422)
    if (!['OPEN', 'IN_PROGRESS'].includes(request.status))
      throw new AppError('This correction has already been resolved or closed.', 409)
    if (!request.attachment) throw new AppError('Supporting evidence is required before applying this correction.', 422)
    if ((staff[column] ?? '') !== (request.currentValue ?? ''))
      throw new AppError(
        'The staff contact has changed since this request was submitted. Close this request and ask for a fresh correction.',
        409,
      )
    const value = correctValue(column, request.correctValue)
    await exec(`UPDATE staff SET ${column}=?,updated_at=NOW() WHERE staff_no=?`, [value, request.staffNo], conn)
    await exec(
      "UPDATE staff_request SET status='RESOLVED',response=?,responded_by=?,responded_at=NOW(),updated_at=NOW() WHERE id=?",
      [parsed.data.response, actor.id, id],
      conn,
    )
    await exec(
      "INSERT INTO hrms_audit_logs (user_id,action,entity,entity_id,summary) VALUES (?,'update','staff',?,?)",
      [
        actor.id,
        request.staffNo,
        `Verified and applied ${request.dataField.toLowerCase()} correction for staff ${request.staffNo}, request #${id}. Verification notes are recorded on the request.`,
      ],
      conn,
    )
    return { staffNo: request.staffNo, field: request.dataField, response: parsed.data.response }
  })
}

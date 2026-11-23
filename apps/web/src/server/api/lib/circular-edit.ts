import type { z } from 'zod'
import { circularContentSchema } from '#/lib/schemas'
import { exec, one, withTransaction } from './db'
import { AppError, notFound } from './errors'

const latin1 = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x00-\xFF]/g, '')

export async function editCircularContent(
  id: number,
  input: z.output<typeof circularContentSchema>,
  userId: number,
  attachmentLink: (data: { id: number; attachment: string | null; attachmentName: string | null }) => string | null,
  isSending: () => boolean = () => false,
) {
  const data = circularContentSchema.parse(input)
  return withTransaction(async (conn) => {
    const row = await one<{ stage: string }>('SELECT stage FROM circular WHERE id=? FOR UPDATE', [id], conn)
    if (!row) throw notFound('Circular')
    if (!['PUBLISHED', 'ARCHIVED'].includes(row.stage))
      throw new AppError('Use the draft editor for this circular.', 409)
    if (isSending()) throw new AppError('Wait for this circular to finish sending before editing it.', 409)
    const attachmentName = data.attachment ? data.attachmentName || 'Circular.pdf' : null
    await exec(
      `UPDATE circular SET letter_no=?,subject=?,message=?,sms_note=?,attachment=?,attachment_name=?,updated_at=NOW() WHERE id=?`,
      [data.letterNo, data.subject, data.message, data.smsNote, data.attachment, attachmentName, id],
      conn,
    )
    const link = attachmentLink({ id, attachment: data.attachment, attachmentName })
    // Keep the original recipients, timestamps and read flags; update their existing copies.
    await exec(
      `UPDATE notification n JOIN hrms_circular_recipients r ON r.notification_id=n.id AND r.staff_no=n.staff_no
      SET n.action=?,n.title=?,n.message=?,n.attachment=? WHERE r.circular_id=?`,
      [
        latin1(`DHR Circular${data.letterNo ? ` : ${data.letterNo}` : ''}`).slice(0, 255),
        latin1(data.subject).slice(0, 600),
        latin1(data.message || data.smsNote || data.subject),
        link,
        id,
      ],
      conn,
    )
    await exec(
      "INSERT INTO hrms_audit_logs (user_id,action,entity,entity_id,summary) VALUES (?,'update','circular',?,?)",
      [
        userId,
        id,
        `Edited ${row.stage.toLowerCase()} circular "${data.subject}"; updated existing portal copies.`.slice(0, 500),
      ],
      conn,
    )
    return { id }
  })
}

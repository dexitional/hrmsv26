// Support requests: telling the people a category is assigned to (Admin →
// Service desk → Assignees) when a staff member raises a request, in their
// portal inbox and by email.
import { SUPPORT_LABELS } from '#/lib/support'
import { properName } from '#/lib/text-case'
import { exec, one, rows } from './db'
import { PLACEMENT, nameSql } from './hr'
import { notifyLater } from './messaging'
import { salutation, supportRequestNew } from './templates'

const latin1 = (t: string) => t.replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '')

export async function notifySupportAssignees(id: number, origin: string) {
  const r = await one<Record<string, any>>(
    `SELECT r.id, r.category, r.title, r.description, r.data_field, r.current_value, r.correct_value, r.staff_no,
            ${nameSql()} AS full_name, u.long_name AS unit_name
       FROM staff_request r JOIN staff s ON s.staff_no = r.staff_no ${PLACEMENT} WHERE r.id = ?`,
    [id],
  )
  if (!r || r.category === 'COUNSELLING') return 0
  const people = await rows<{ staffNo: number; notifyEmail: number; title: string | null; fname: string; lname: string; gender: string | null; email: string | null }>(
    `SELECT a.staff_no, a.notify_email, s.title, s.fname, s.lname, s.gender, LOWER(TRIM(s.ucc_mail)) AS email
       FROM hrms_support_assignees a JOIN staff s ON s.staff_no = a.staff_no WHERE a.category = ? AND a.staff_no <> ?`,
    [r.category, r.staffNo],
  )
  const label = SUPPORT_LABELS[r.category] ?? r.category
  const link = `${(process.env.APP_URL || origin).replace(/\/$/, '')}/admin/service-desk`
  for (const p of people) {
    void exec(
      "INSERT INTO notification (type, staff_no, action, title, message, read_flag, priority, datetime, hrms_priority, category, link, link_label) VALUES ('REQUEST', ?, 'Support request - New', ?, ?, '0', '2', NOW(), 'IMPORTANT', 'SUPPORT', ?, 'Open the service desk')",
      [p.staffNo, latin1(`New ${label.toLowerCase()} request #${r.id}: ${r.title}`).slice(0, 600), latin1(`${properName(r.fullName) ?? r.fullName} (${r.staffNo}) raised a request: ${r.description}`).slice(0, 5000), '/admin/service-desk'],
    ).catch(() => undefined)
    if (Number(p.notifyEmail) && p.email) {
      const m = supportRequestNew({
        salute: salutation(p),
        category: label,
        id: Number(r.id),
        title: r.title,
        description: r.description ?? '',
        requester: properName(r.fullName) ?? r.fullName,
        requesterUnit: properName(r.unitName) ?? null,
        dataField: r.dataField,
        currentValue: r.currentValue,
        correctValue: r.correctValue,
        link,
      })
      notifyLater({ kind: 'support_request', key: `support:${r.id}:${p.staffNo}`, name: properName(`${p.fname} ${p.lname}`), staffNo: p.staffNo, entityId: Number(r.id), email: p.email, ...m })
    }
  }
  return people.length
}

// Support requests staff raise from the portal (legacy staff_request):
// Helpdesk & Support, Eduroam & Wi-Fi, counselling and HR enquiries.
//   GET  /api/service-desk?category=&status=&q=&page=
//   POST /api/service-desk/:id/respond   { status: IN_PROGRESS | RESOLVED, response }
//   GET  /api/service-desk/assignees   POST /api/service-desk/assignees   DELETE /api/service-desk/assignees/:id
//        who each category goes to (portal inbox + email on every new request)
import { Hono } from 'hono'
import { SERVICE_CATEGORIES, serviceResponseSchema, supportAssigneeSchema } from '#/lib/schemas'
import { HELPDESK_CODES, SUPPORT_LABELS } from '#/lib/support'
import { requirePermission } from '../lib/auth'
import { audit } from '../lib/audit'
import { exec, like, one, paging, parseId, rows, scalar } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import type { SessionUser } from '#/server/session-core'
import { PLACEMENT, activeStaffSql, nameSql, requireStaff } from '../lib/hr'
import { validate } from '../lib/validate'
import { inbox } from '../lib/inbox'
import { applyContactCorrectionSchema, contactCorrectionColumn } from '#/lib/contact-correction'
import { applyContactCorrection } from '../lib/contact-correction'

// Counselling requests are confidential: only administrators and HR officers see them.
const seesCounselling = (u: SessionUser) => u.role === 'administrator' || u.role === 'hr_officer'

export const serviceDeskRoute = new Hono()
  .get('/assignees', requirePermission('servicedesk', 'view'), async (c) => {
    const list = await rows<Record<string, any>>(
      `SELECT a.id, a.category, a.staff_no, a.notify_email, ${nameSql()} AS full_name, u.long_name AS unit_name, j.title AS job_title,
              LOWER(TRIM(s.ucc_mail)) AS ucc_mail, (${activeStaffSql()}) AS active
         FROM hrms_support_assignees a JOIN staff s ON s.staff_no = a.staff_no ${PLACEMENT}
        ORDER BY a.category, full_name`,
    )
    const counts = await rows<{ category: string; open: number }>("SELECT category, COUNT(*) AS open FROM staff_request WHERE status IN ('OPEN', 'IN_PROGRESS') GROUP BY category")
    return c.json({
      categories: Object.entries(SUPPORT_LABELS)
        .filter(([code]) => code !== 'COUNSELLING' && code !== 'IT')
        .map(([code, label]) => ({ code, label, open: Number(counts.find((x) => x.category === code)?.open ?? 0), assignees: list.filter((a) => a.category === code) })),
    })
  })
  .post('/assignees', requirePermission('servicedesk', 'manage'), validate('json', supportAssigneeSchema), async (c) => {
    const d = c.req.valid('json')
    if (d.category === 'COUNSELLING') throw new AppError('Counselling requests are confidential and are not sent to assignees.', 422)
    const staff = await requireStaff(d.staffNo)
    if (await one('SELECT id FROM hrms_support_assignees WHERE category = ? AND staff_no = ?', [d.category, d.staffNo]))
      throw new AppError(`${staff.fullName} is already assigned to ${SUPPORT_LABELS[d.category]}.`, 409)
    await exec('INSERT INTO hrms_support_assignees (category, staff_no, notify_email, created_by) VALUES (?, ?, ?, ?)', [d.category, d.staffNo, d.notifyEmail ? 1 : 0, c.get('user').id])
    audit(c.get('user'), 'create', 'service_request', 0, `Assigned ${staff.fullName} (${d.staffNo}) to ${SUPPORT_LABELS[d.category]} support requests`)
    return c.json({ ok: true }, 201)
  })
  .delete('/assignees/:id', requirePermission('servicedesk', 'manage'), async (c) => {
    const id = parseId(c.req.param('id'))
    const a = await one<{ category: string; staffNo: number }>('SELECT category, staff_no FROM hrms_support_assignees WHERE id = ?', [id])
    if (!a) throw notFound('Assignee')
    await exec('DELETE FROM hrms_support_assignees WHERE id = ?', [id])
    audit(c.get('user'), 'delete', 'service_request', 0, `Removed staff ${a.staffNo} from ${SUPPORT_LABELS[a.category] ?? a.category} support requests`)
    return c.json({ ok: true })
  })
  .get('/', requirePermission('servicedesk', 'view'), async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 20)
    const where = [seesCounselling(c.get('user')) ? '1 = 1' : "r.category <> 'COUNSELLING'"]
    const params: Array<unknown> = []
    if (q.category === 'HELPDESK') (where.push(`r.category IN (${['IT', ...HELPDESK_CODES].map(() => '?').join(', ')})`), params.push('IT', ...HELPDESK_CODES))
    else if (q.category && (SERVICE_CATEGORIES as ReadonlyArray<string>).includes(q.category)) (where.push('r.category = ?'), params.push(q.category))
    if (q.q) (where.push(`(r.title LIKE ? OR r.description LIKE ? OR ${nameSql()} LIKE ? OR r.staff_no LIKE ?)`), params.push(like(q.q), like(q.q), like(q.q), like(q.q)))
    const base = `FROM staff_request r JOIN staff s ON s.staff_no = r.staff_no ${PLACEMENT} LEFT JOIN hrms_users x ON x.id = r.responded_by WHERE ${where.join(' AND ')}`
    const sw = q.status ? ' AND r.status = ?' : ''
    const [data, total, counts] = await Promise.all([
      rows(
        `SELECT r.id, r.staff_no, ${nameSql()} AS full_name, u.long_name AS unit_name, s.phone, LOWER(TRIM(s.ucc_mail)) AS ucc_mail,
                r.category, r.title, r.description, r.data_field, r.current_value, r.correct_value, r.attachment, r.attachment_name, r.status, r.response, r.responded_at,
                x.full_name AS responded_by_name, r.created_at
           ${base}${sw} ORDER BY FIELD(r.status, 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'), r.created_at DESC LIMIT ? OFFSET ?`,
        [...params, ...(q.status ? [q.status] : []), limit, offset],
      ),
      scalar(`SELECT COUNT(*) ${base}${sw}`, [...params, ...(q.status ? [q.status] : [])]),
      rows<{ status: string; n: number }>(`SELECT r.status, COUNT(*) AS n ${base} GROUP BY r.status`, params),
    ])
    return c.json({ data, total, page, pageSize, counts: counts.map((x) => ({ status: x.status, count: Number(x.n) })) })
  })
  .post('/:id/apply-correction', requirePermission('servicedesk', 'edit'), requirePermission('staff', 'edit'), validate('json', applyContactCorrectionSchema), async (c) => {
    const result = await applyContactCorrection(parseId(c.req.param('id')), c.get('user'), c.req.valid('json'))
    inbox({
      staffNo: result.staffNo, category: 'SUPPORT', priority: 'IMPORTANT',
      title: `Verified correction: ${result.field}`,
      message: `HR has verified and updated your ${result.field.toLowerCase()}. ${result.response}`,
      link: '/portal/profile', linkLabel: 'View your profile',
    })
    return c.json({ ok: true })
  })
  .post('/:id/respond', requirePermission('servicedesk', 'edit'), validate('json', serviceResponseSchema), async (c) => {
    const id = parseId(c.req.param('id'))
    const { status, response } = c.req.valid('json')
    const row = await one<{ staffNo: number; title: string; category: string; dataField: string | null }>('SELECT staff_no, title, category, data_field FROM staff_request WHERE id = ?', [id])
    if (!row || (row.category === 'COUNSELLING' && !seesCounselling(c.get('user')))) throw notFound('Request')
    const contact = row.category === 'DATA_CORRECTION' && contactCorrectionColumn(row.dataField)
    if (contact && status === 'RESOLVED') throw new AppError('Use Verify and apply to resolve a contact correction, or close it without applying.', 422)
    const updated = await exec(`UPDATE staff_request SET status = ?, response = ?, responded_by = ?, responded_at = NOW() WHERE id = ?${contact ? " AND status IN ('OPEN','IN_PROGRESS')" : ''}`, [status, response, c.get('user').id, id])
    if (!updated.affectedRows) throw new AppError('This request has already been resolved or closed.', 409)
    // Into the staff member's portal inbox.
    inbox({
      staffNo: row.staffNo,
      category: 'SUPPORT',
      priority: row.category === 'DATA_CORRECTION' ? 'IMPORTANT' : 'REGULAR',
      title: `${status === 'RESOLVED' ? 'Resolved' : 'Update'}: ${row.title}`,
      message: response,
      link: `/portal/support/${row.category === 'COUNSELLING' ? 'counselling' : row.category === 'EDUROAM' ? 'eduroam' : 'it'}`,
      linkLabel: 'See the request',
    })
    audit(c.get('user'), 'update', 'service_request', id, `${status === 'RESOLVED' ? 'Resolved' : 'Responded to'} request #${id}: ${row.title}`)
    return c.json({ ok: true })
  })

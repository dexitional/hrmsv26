// Accommodation applications in the admin (Modules → Accommodation): HR
// receives the applications, checks the points and decides.
//   GET  /api/accommodation                  ?category=&status=&year=&q=&page=  ranked by points
//   GET  /api/accommodation/years
//   GET  /api/accommodation/:id
//   PUT  /api/accommodation/:id/assess       { points, status, allocatedHouse, remark }
import { Hono } from 'hono'
import { ACCOMMODATION_STATUSES, STATUS_LABELS, accommodationAssessSchema, allocationSummary } from '#/lib/accommodation'
import type { Allocation } from '#/lib/accommodation'
import { date } from '#/lib/format'
import type { AccommodationStatus } from '#/lib/accommodation'
import { requirePermission } from '../lib/auth'
import { audit } from '../lib/audit'
import { APPLICATION_COLUMNS, loadApplication, shapeApplication } from '../lib/accommodation'
import { exec, like, paging, parseId, rows, scalar } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { inbox } from '../lib/inbox'
import { validate } from '../lib/validate'

const view = requirePermission('accommodation', 'view')
const edit = requirePermission('accommodation', 'edit')

const NOTICE: Partial<Record<AccommodationStatus, (a: Allocation, remark: string) => [string, string]>> = {
  UNDER_REVIEW: () => ['Accommodation application under review', 'The Directorate of Human Resource is reviewing your accommodation application. You can no longer change or withdraw it.'],
  ALLOCATED: (a, remark) => [
    'Accommodation allocated',
    `You have been allocated University accommodation: ${allocationSummary(a)}, from ${date(a.allocatedOn, 'long')}.${a.occupyBy ? ` Please take it up by ${date(a.occupyBy, 'long')}.` : ''}${remark ? ` ${remark}` : ''} The details are on your application.`,
  ],
  NOT_ALLOCATED: (_h, remark) => ['Accommodation not allocated', `Your accommodation application was not successful this time${remark ? `: ${remark}` : '.'}`],
}

export const accommodationRoute = new Hono()
  .get('/', view, async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 25)
    const where: Array<string> = ['1 = 1']
    const params: Array<unknown> = []
    if (q.category === 'SM' || q.category === 'SS') (where.push('a.category = ?'), params.push(q.category))
    if (q.year && /^\d{4}$/.test(q.year)) (where.push('YEAR(a.applied_at) = ?'), params.push(Number(q.year)))
    if (q.q) {
      const t = q.q.trim()
      where.push('(a.full_name LIKE ? OR a.unit_name LIKE ? OR a.staff_no = ? OR a.preferences LIKE ?)')
      params.push(like(t), like(t), Number(t) || 0, like(t))
    }
    const base = `FROM hrms_accommodation_applications a LEFT JOIN hrms_users u ON u.id = a.assessed_by WHERE ${where.join(' AND ')}`
    const status = (ACCOMMODATION_STATUSES as ReadonlyArray<string>).includes(q.status ?? '') ? q.status : ''
    const filtered = status ? `${base} AND a.status = ?` : base
    const fparams = status ? [...params, status] : params
    const [data, total, counts] = await Promise.all([
      rows(
        `SELECT ${APPLICATION_COLUMNS}, COALESCE(a.assessed_total, a.claimed_total) AS rank_points ${filtered}
          ORDER BY a.status IN ('WITHDRAWN') ASC, rank_points DESC, a.applied_at ASC LIMIT ? OFFSET ?`,
        [...fparams, limit, offset],
      ),
      scalar(`SELECT COUNT(*) ${filtered}`, fparams),
      rows(`SELECT a.status, COUNT(*) AS count ${base} GROUP BY a.status`, params),
    ])
    return c.json({ data: data.map(shapeApplication), total, page, pageSize, counts })
  })
  .get('/years', view, async (c) =>
    c.json((await rows<{ year: number }>('SELECT DISTINCT YEAR(applied_at) AS year FROM hrms_accommodation_applications ORDER BY year DESC')).map((r) => Number(r.year))),
  )
  .get('/:id', view, async (c) => {
    const a = await loadApplication(parseId(c.req.param('id')))
    if (!a) throw notFound('Application')
    return c.json(a)
  })
  .put('/:id/assess', edit, validate('json', accommodationAssessSchema), async (c) => {
    const me = c.get('user')
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    const a = await loadApplication(id)
    if (!a) throw notFound('Application')
    if (a.status === 'WITHDRAWN') throw new AppError('This application was withdrawn by the staff member.', 409)
    // Senior staff have no duty points on their form.
    const points = { ...d.points, duty: a.category === 'SS' ? 0 : d.points.duty }
    const total = points.status + points.service + points.accommodation + points.family + points.duty
    // The apartment is kept only while the stage is Allocated.
    const al = d.status === 'ALLOCATED' ? d.allocation : null
    await exec(
      `UPDATE hrms_accommodation_applications
          SET assessed_points = ?, assessed_total = ?, status = ?, hr_remark = ?, assessed_by = ?, assessed_at = NOW(),
              allocated_house = ?, allocated_type = ?, allocated_block = ?, allocated_location = ?, allocated_bedrooms = ?,
              allocated_on = ?, occupy_by = ?, allocated_rent = ?, allocation_notes = ?
        WHERE id = ?`,
      [
        JSON.stringify({ ...points, total }),
        total,
        d.status,
        d.remark || null,
        me.id,
        al?.house || null,
        al?.type || null,
        al?.block || null,
        al?.location || null,
        al?.bedrooms ?? null,
        al?.allocatedOn ?? null,
        al?.occupyBy ?? null,
        al?.rent ?? null,
        al?.notes || null,
        id,
      ],
    )
    // The staff member hears of it in their portal inbox when the stage changes, or the apartment does.
    const moved = d.status === 'ALLOCATED' && a.status === 'ALLOCATED' && allocationSummary(a.allocation) !== allocationSummary(d.allocation)
    const notice = d.status !== a.status || moved ? NOTICE[d.status] : undefined
    if (notice) {
      const [title, message] = notice(d.allocation, d.remark)
      inbox({ staffNo: Number(a.staffNo), category: 'GENERAL', priority: d.status === 'ALLOCATED' ? 'IMPORTANT' : 'REGULAR', title: moved ? 'Accommodation allocation changed' : title, message, link: `/portal/forms/accommodation/${id}`, linkLabel: 'See my application' })
    }
    audit(me, 'update', 'accommodation', id, `Accommodation application #${id} of ${a.fullName} (${a.staffNo}): ${total} points, ${STATUS_LABELS[d.status]}${al ? ` (${allocationSummary(al)})` : ''}`)
    return c.json({ ok: true, total })
  })

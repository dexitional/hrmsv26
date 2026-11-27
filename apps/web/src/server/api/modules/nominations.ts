// Staff Reward and Recognition in the admin (Modules → Awards): nominations
// from the staff portal, the nominees they name, and the areas of award.
//   GET  /api/nominations                 ?year=&status=&area=&q=&page=
//   GET  /api/nominations/years
//   GET  /api/nominations/nominees        ?year=   nominees with how many nominations, best first
//   GET  /api/nominations/:id             PUT /api/nominations/:id/decision
//   GET  /api/nominations/areas           POST /api/nominations/areas   PUT /api/nominations/areas/:id
import { Hono } from 'hono'
import { NOMINATION_LABELS, NOMINATION_STATUSES, awardAreaSchema, nominationDecisionSchema } from '#/lib/nominations'
import type { NominationStatus } from '#/lib/nominations'
import { requirePermission } from '../lib/auth'
import { audit } from '../lib/audit'
import { exec, insert, like, one, paging, parseId, rows, scalar } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { inbox } from '../lib/inbox'
import { loadNomination, shapeNomination } from '../lib/nominations'
import { validate } from '../lib/validate'

const view = requirePermission('awards', 'view')
const edit = requirePermission('awards', 'edit')

export const nominationsRoute = new Hono()
  .get('/areas', view, async (c) =>
    c.json(
      await rows(
        `SELECT a.*, (SELECT COUNT(*) FROM hrms_award_nominations n WHERE n.area_id = a.id AND n.status <> 'WITHDRAWN') AS nominations
           FROM hrms_award_areas a ORDER BY a.active DESC, a.sort, a.title`,
      ),
    ),
  )
  .post('/areas', edit, validate('json', awardAreaSchema), async (c) => {
    const d = c.req.valid('json')
    if (await one('SELECT id FROM hrms_award_areas WHERE title = ?', [d.title])) throw new AppError('There is already an area of award with that title.', 409)
    const id = await insert('hrms_award_areas', { ...d, active: d.active ? 1 : 0 })
    audit(c.get('user'), 'create', 'award_area', id, `Added the area of award “${d.title}”`)
    return c.json({ id }, 201)
  })
  .put('/areas/:id', edit, validate('json', awardAreaSchema), async (c) => {
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    if (await one('SELECT id FROM hrms_award_areas WHERE title = ? AND id <> ?', [d.title, id])) throw new AppError('There is already an area of award with that title.', 409)
    const done = await exec('UPDATE hrms_award_areas SET title = ?, criteria = ?, eligible = ?, active = ?, sort = ? WHERE id = ?', [d.title, d.criteria || null, d.eligible, d.active ? 1 : 0, d.sort, id])
    if (!done.affectedRows) throw notFound('Area of award')
    audit(c.get('user'), 'update', 'award_area', id, `Updated the area of award “${d.title}”`)
    return c.json({ id })
  })
  .get('/years', view, async (c) => c.json((await rows<{ year: number }>('SELECT DISTINCT year FROM hrms_award_nominations ORDER BY year DESC')).map((r) => Number(r.year))))
  .get('/nominees', view, async (c) => {
    const year = Number(c.req.query('year')) || new Date().getFullYear()
    const list = await rows(
      `SELECT nominee_staff_no, MAX(nominee_name) AS nominee_name, MAX(nominee_rank) AS nominee_rank, MAX(nominee_unit) AS nominee_unit,
              COUNT(*) AS nominations, COUNT(DISTINCT nominator_staff_no) AS nominators, GROUP_CONCAT(DISTINCT area_title ORDER BY area_title SEPARATOR ' · ') AS areas,
              SUM(status = 'SHORTLISTED') AS shortlisted, SUM(status = 'AWARDED') AS awarded
         FROM hrms_award_nominations WHERE year = ? AND status <> 'WITHDRAWN'
        GROUP BY nominee_staff_no ORDER BY awarded DESC, nominations DESC, nominee_name LIMIT 500`,
      [year],
    )
    return c.json({ year, data: list })
  })
  .get('/', view, async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 25)
    const where: Array<string> = ['1 = 1']
    const params: Array<unknown> = []
    if (q.year && /^\d{4}$/.test(q.year)) (where.push('n.year = ?'), params.push(Number(q.year)))
    if (q.area) (where.push('n.area_id = ?'), params.push(Number(q.area)))
    if (q.nominee) (where.push('n.nominee_staff_no = ?'), params.push(Number(q.nominee)))
    if (q.q) {
      const t = q.q.trim()
      where.push('(n.nominee_name LIKE ? OR n.nominator_name LIKE ? OR n.nominee_unit LIKE ? OR n.area_title LIKE ? OR n.nominee_staff_no = ?)')
      params.push(like(t), like(t), like(t), like(t), Number(t) || 0)
    }
    const base = `FROM hrms_award_nominations n WHERE ${where.join(' AND ')}`
    const status = (NOMINATION_STATUSES as ReadonlyArray<string>).includes(q.status ?? '') ? q.status : ''
    const filtered = status ? `${base} AND n.status = ?` : base
    const fparams = status ? [...params, status] : params
    const [data, total, counts] = await Promise.all([
      rows(`SELECT n.* ${filtered} ORDER BY n.status = 'WITHDRAWN', n.created_at DESC, n.id DESC LIMIT ? OFFSET ?`, [...fparams, limit, offset]),
      scalar(`SELECT COUNT(*) ${filtered}`, fparams),
      rows(`SELECT n.status, COUNT(*) AS count ${base} GROUP BY n.status`, params),
    ])
    return c.json({ data: data.map(shapeNomination), total, page, pageSize, counts })
  })
  .get('/:id', view, async (c) => {
    const n = await loadNomination(parseId(c.req.param('id')))
    if (!n) throw notFound('Nomination')
    // Others' nominations of the same nominee this year, to read together.
    const others = await rows(
      "SELECT id, nominator_name, area_title, status, created_at FROM hrms_award_nominations WHERE nominee_staff_no = ? AND year = ? AND id <> ? AND status <> 'WITHDRAWN' ORDER BY created_at",
      [n.nomineeStaffNo, n.year, n.id],
    )
    return c.json({ ...n, others })
  })
  .put('/:id/decision', edit, validate('json', nominationDecisionSchema), async (c) => {
    const me = c.get('user')
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    const n = await loadNomination(id)
    if (!n) throw notFound('Nomination')
    if (n.status === 'WITHDRAWN') throw new AppError('The nominator withdrew this nomination.', 409)
    const awarded = d.status === 'AWARDED'
    await exec(
      'UPDATE hrms_award_nominations SET status = ?, hr_remark = ?, award_title = ?, awarded_on = ?, decided_by = ?, decided_at = NOW() WHERE id = ?',
      [d.status, d.remark || null, awarded ? d.awardTitle : null, awarded ? d.awardedOn : null, me.id, id],
    )
    // In the portal inbox when the stage changes: the nominator always; the nominee only when awarded.
    if (d.status !== n.status) {
      const nomineeName = n.nomineeName
      const words: Partial<Record<NominationStatus, string>> = {
        SHORTLISTED: `Your nomination of ${nomineeName} for “${n.areaTitle}” has been shortlisted.`,
        AWARDED: `Your nominee ${nomineeName} has received the award: ${d.awardTitle}.`,
        NOT_SELECTED: `Your nomination of ${nomineeName} for “${n.areaTitle}” was not selected this time.${d.remark ? ` ${d.remark}` : ''} Thank you for taking part.`,
      }
      if (words[d.status])
        inbox({ staffNo: Number(n.nominatorStaffNo), category: 'GENERAL', priority: 'REGULAR', title: `Award nomination: ${NOMINATION_LABELS[d.status].toLowerCase()}`, message: words[d.status]!, link: `/portal/forms/nominations/${id}`, linkLabel: 'See the nomination' })
      if (awarded)
        inbox({
          staffNo: Number(n.nomineeStaffNo),
          category: 'GENERAL',
          priority: 'IMPORTANT',
          title: 'Congratulations on your award',
          message: `The University recognises your work with the award: ${d.awardTitle} (${n.areaTitle}). Congratulations from the Directorate of Human Resource.`,
        })
    }
    audit(me, 'update', 'nomination', id, `Award nomination #${id} of ${n.nomineeName} (${n.nomineeStaffNo}): ${NOMINATION_LABELS[d.status]}${awarded ? ` — ${d.awardTitle}` : ''}`)
    return c.json({ ok: true })
  })

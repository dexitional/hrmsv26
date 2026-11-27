// Accommodation applications in the staff portal (Forms → Accommodation).
//   GET  /api/portal/accommodation            my applications, my form and what it is pre-filled with
//   GET  /api/portal/accommodation/:id        one of my applications
//   POST /api/portal/accommodation            apply
//   PUT  /api/portal/accommodation/:id        change it while it is still SUBMITTED
//   POST /api/portal/accommodation/:id/withdraw
import { Hono } from 'hono'
import { accommodationApplySchema } from '#/lib/accommodation'
import { audit } from '../lib/audit'
import { applicantContext, loadApplication, saveApplication, shapeApplication } from '../lib/accommodation'
import { exec, parseId, rows } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { requireStaffUser } from '../lib/portal'
import { validate } from '../lib/validate'

const say = (me: { fullName: string; staffNo: number }, what: string) => `Staff portal: ${me.fullName} (${me.staffNo}) ${what}`

export const portalAccommodationRoute = new Hono()
  .use(requireStaffUser)

  .get('/', async (c) => {
    const me = c.get('staff')
    const [ctx, list] = await Promise.all([
      applicantContext(me.staffNo),
      rows('SELECT a.*, NULL AS assessed_by_name FROM hrms_accommodation_applications a WHERE a.staff_no = ? ORDER BY a.applied_at DESC, a.id DESC', [me.staffNo]),
    ])
    return c.json({ ...ctx, applications: list.map(shapeApplication) })
  })
  .get('/:id', async (c) => {
    const me = c.get('staff')
    const a = await loadApplication(parseId(c.req.param('id')))
    if (!a || Number(a.staffNo) !== me.staffNo) throw notFound('Application')
    return c.json(a)
  })
  .post('/', validate('json', accommodationApplySchema), async (c) => {
    const me = c.get('staff')
    const r = await saveApplication(me.staffNo, c.req.valid('json'), null)
    audit(null, 'create', 'accommodation', r.id, say(me, `applied for University accommodation (${r.category}, ${r.points.total} points claimed)`))
    return c.json(r, 201)
  })
  .put('/:id', validate('json', accommodationApplySchema), async (c) => {
    const me = c.get('staff')
    const id = parseId(c.req.param('id'))
    const r = await saveApplication(me.staffNo, c.req.valid('json'), id)
    audit(null, 'update', 'accommodation', id, say(me, `changed accommodation application #${id}`))
    return c.json(r)
  })
  .post('/:id/withdraw', async (c) => {
    const me = c.get('staff')
    const id = parseId(c.req.param('id'))
    const done = await exec("UPDATE hrms_accommodation_applications SET status = 'WITHDRAWN', withdrawn_at = NOW() WHERE id = ? AND staff_no = ? AND status = 'SUBMITTED'", [id, me.staffNo])
    if (!done.affectedRows) throw new AppError('Only an application not yet taken up by the Directorate of Human Resource can be withdrawn.', 409)
    audit(null, 'update', 'accommodation', id, say(me, `withdrew accommodation application #${id}`))
    return c.json({ ok: true })
  })

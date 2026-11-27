// Staff Reward and Recognition nominations in the staff portal (Forms → Award nomination).
//   GET  /api/portal/nominations                 my nominations, the areas of award and my particulars
//   GET  /api/portal/nominations/staff?q=        colleagues to nominate (University-wide)
//   GET  /api/portal/nominations/staff/:no       a colleague's particulars, as the form shows them
//   GET  /api/portal/nominations/:id             one of my nominations
//   POST /api/portal/nominations                 nominate
//   PUT  /api/portal/nominations/:id             change it while SUBMITTED
//   POST /api/portal/nominations/:id/withdraw
// Nominations are confidential: the nominee does not see nominations of them.
import { Hono } from 'hono'
import { nominationSchema } from '#/lib/nominations'
import { audit } from '../lib/audit'
import { exec, parseId, rows } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { activeAreas, loadNomination, saveNomination, searchStaff, shapeNomination, staffParticulars } from '../lib/nominations'
import { requireStaffUser } from '../lib/portal'
import { validate } from '../lib/validate'
import { sendStored, storedMime } from '../lib/storage'

const say = (me: { fullName: string; staffNo: number }, what: string) => `Staff portal: ${me.fullName} (${me.staffNo}) ${what}`

export const portalNominationsRoute = new Hono()
  .use(requireStaffUser)

  .get('/', async (c) => {
    const me = c.get('staff')
    const [mine, areas, nominator] = await Promise.all([
      rows('SELECT * FROM hrms_award_nominations WHERE nominator_staff_no = ? ORDER BY created_at DESC, id DESC', [me.staffNo]),
      activeAreas(),
      staffParticulars(me.staffNo),
    ])
    return c.json({ nominations: mine.map(shapeNomination), areas, nominator })
  })
  .get('/staff', async (c) => c.json(await searchStaff(c.req.query('q') ?? '', c.get('staff').staffNo)))
  .get('/staff/:no', async (c) => {
    const p = await staffParticulars(parseId(c.req.param('no')), true)
    if (!p) throw notFound('Staff member')
    return c.json(p)
  })
  // A supporting document of one of my nominations (only paths recorded on it).
  .get('/:id/file', async (c) => {
    const n = await loadNomination(parseId(c.req.param('id')))
    const path = c.req.query('path') ?? ''
    if (!n || Number(n.nominatorStaffNo) !== c.get('staff').staffNo || !n.attachments.some((a) => a.file === path)) throw notFound('Document')
    const relative = path.replace(/^\/api\/files\//, '')
    const res = await sendStored(c, relative, { 'content-disposition': `${storedMime(relative) === 'application/pdf' ? 'inline' : 'attachment'}; filename="${relative.split('/').pop()}"`, 'cache-control': 'private, no-store' })
    if (!res) throw notFound('Document')
    return res
  })
  .get('/:id', async (c) => {
    const n = await loadNomination(parseId(c.req.param('id')))
    if (!n || Number(n.nominatorStaffNo) !== c.get('staff').staffNo) throw notFound('Nomination')
    return c.json(n)
  })
  .post('/', validate('json', nominationSchema), async (c) => {
    const me = c.get('staff')
    const r = await saveNomination(me.staffNo, c.req.valid('json'), null)
    audit(null, 'create', 'nomination', r.id, say(me, `nominated ${r.nominee.fullName} (${r.nominee.staffNo}) for a staff award`))
    return c.json({ id: r.id }, 201)
  })
  .put('/:id', validate('json', nominationSchema), async (c) => {
    const me = c.get('staff')
    const id = parseId(c.req.param('id'))
    await saveNomination(me.staffNo, c.req.valid('json'), id)
    audit(null, 'update', 'nomination', id, say(me, `changed award nomination #${id}`))
    return c.json({ id })
  })
  .post('/:id/withdraw', async (c) => {
    const me = c.get('staff')
    const id = parseId(c.req.param('id'))
    const done = await exec("UPDATE hrms_award_nominations SET status = 'WITHDRAWN', withdrawn_at = NOW() WHERE id = ? AND nominator_staff_no = ? AND status = 'SUBMITTED'", [id, me.staffNo])
    if (!done.affectedRows) throw new AppError('Only a nomination not yet taken up by the Directorate of Human Resource can be withdrawn.', 409)
    audit(null, 'update', 'nomination', id, say(me, `withdrew award nomination #${id}`))
    return c.json({ ok: true })
  })

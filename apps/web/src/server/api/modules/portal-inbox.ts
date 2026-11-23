// The staff member's Inbox (legacy notification table, see lib/inbox.ts).
//   GET  /api/portal/inbox?folder=inbox|unread|starred|archived&category=&priority=&q=&page=
//   GET  /api/portal/inbox/:id                 one message (marks it read)
//   POST /api/portal/inbox/:id/star     { on }
//   POST /api/portal/inbox/:id/archive  { on }
//   POST /api/portal/inbox/:id/read     { on }
//   POST /api/portal/inbox/read-all     { category?, priority? }
import { Hono } from 'hono'
import { z } from 'zod'
import { INBOX_CATEGORIES, INBOX_PRIORITIES } from '#/lib/inbox'
import { exec, like, one, paging, parseId, rows, scalar } from '../lib/db'
import { notFound } from '../lib/errors'
import { CATEGORY_SQL, PRIORITY_SQL } from '../lib/inbox'
import { requireStaffUser } from '../lib/portal'
import { validate } from '../lib/validate'

const toggle = z.object({ on: z.boolean() })

/** A circular's notice opens the circular; others keep their own link. */
const LINK_SQL = `COALESCE(n.link, IF(cr.circular_id IS NULL, NULL, CONCAT('/portal/circulars/', cr.circular_id)))`
const LINK_LABEL_SQL = `COALESCE(n.link_label, IF(cr.circular_id IS NULL, NULL, 'Read the circular'))`
const FROM = 'FROM notification n LEFT JOIN hrms_circular_recipients cr ON cr.notification_id = n.id'

export const portalInboxRoute = new Hono()
  .use(requireStaffUser)

  .get('/', async (c) => {
    const me = c.get('staff')
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 30)
    const where = ['n.staff_no = ?']
    const params: Array<unknown> = [me.staffNo]
    if (q.folder === 'archived') where.push('n.archived_at IS NOT NULL')
    else where.push('n.archived_at IS NULL')
    if (q.folder === 'starred') where.push('n.starred = 1')
    if (q.folder === 'unread') where.push("n.read_flag = '0'")
    if (q.category && INBOX_CATEGORIES.some((x) => x.code === q.category)) (where.push(`${CATEGORY_SQL} = ?`), params.push(q.category))
    if (q.priority && (INBOX_PRIORITIES as ReadonlyArray<string>).includes(q.priority)) (where.push(`${PRIORITY_SQL} = ?`), params.push(q.priority))
    if (q.q) (where.push('(n.title LIKE ? OR n.message LIKE ?)'), params.push(like(q.q), like(q.q)))
    const w = where.join(' AND ')
    const [data, total, folders, categories, priorities] = await Promise.all([
      rows(
        `SELECT n.id, n.title, n.action, LEFT(n.message, 240) AS snippet, n.datetime, n.read_flag = '1' AS is_read, n.starred, n.archived_at IS NOT NULL AS archived,
                ${CATEGORY_SQL} AS category, ${PRIORITY_SQL} AS priority, ${LINK_SQL} AS link, ${LINK_LABEL_SQL} AS link_label
           ${FROM} WHERE ${w}
          ORDER BY n.datetime DESC, n.id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      ),
      scalar(`SELECT COUNT(*) ${FROM} WHERE ${w}`, params),
      one<Record<string, number>>(
        `SELECT SUM(n.archived_at IS NULL AND n.read_flag = '0') AS unread, SUM(n.archived_at IS NULL AND n.starred = 1) AS starred,
                SUM(n.archived_at IS NULL) AS inbox, SUM(n.archived_at IS NOT NULL) AS archived
           FROM notification n WHERE n.staff_no = ?`,
        [me.staffNo],
      ),
      rows<{ category: string; unread: number; total: number }>(
        `SELECT ${CATEGORY_SQL} AS category, SUM(n.read_flag = '0') AS unread, COUNT(*) AS total
           FROM notification n WHERE n.staff_no = ? AND n.archived_at IS NULL GROUP BY 1`,
        [me.staffNo],
      ),
      rows<{ priority: string; unread: number }>(
        `SELECT ${PRIORITY_SQL} AS priority, SUM(n.read_flag = '0') AS unread FROM notification n WHERE n.staff_no = ? AND n.archived_at IS NULL GROUP BY 1`,
        [me.staffNo],
      ),
    ])
    return c.json({
      data,
      total,
      page,
      pageSize,
      counts: {
        unread: Number(folders?.unread ?? 0),
        starred: Number(folders?.starred ?? 0),
        inbox: Number(folders?.inbox ?? 0),
        archived: Number(folders?.archived ?? 0),
        categories: Object.fromEntries(categories.map((x) => [x.category, { unread: Number(x.unread), total: Number(x.total) }])),
        priorities: Object.fromEntries(priorities.map((x) => [x.priority, Number(x.unread)])),
      },
    })
  })
  .post('/read-all', validate('json', z.object({ category: z.string().max(30).optional(), priority: z.string().max(12).optional() })), async (c) => {
    const me = c.get('staff')
    const { category, priority } = c.req.valid('json')
    const extra = [category ? ` AND ${CATEGORY_SQL} = ?` : '', priority ? ` AND ${PRIORITY_SQL} = ?` : ''].join('')
    const r = await exec(`UPDATE notification n SET n.read_flag = '1', n.read_at = NOW() WHERE n.staff_no = ? AND n.read_flag = '0' AND n.archived_at IS NULL${extra}`, [
      me.staffNo,
      ...(category ? [category] : []),
      ...(priority ? [priority] : []),
    ])
    return c.json({ ok: true, marked: r.affectedRows })
  })
  .get('/:id', async (c) => {
    const me = c.get('staff')
    const id = parseId(c.req.param('id'))
    const m = await one<Record<string, any>>(
      `SELECT n.id, n.title, n.action, n.message, n.attachment, n.datetime, n.read_flag = '1' AS was_read, n.starred, n.archived_at IS NOT NULL AS archived,
              ${CATEGORY_SQL} AS category, ${PRIORITY_SQL} AS priority, ${LINK_SQL} AS link, ${LINK_LABEL_SQL} AS link_label
         ${FROM} WHERE n.id = ? AND n.staff_no = ?`,
      [id, me.staffNo],
    )
    if (!m) throw notFound('Message')
    if (!Number(m.wasRead)) await exec("UPDATE notification SET read_flag = '1', read_at = NOW() WHERE id = ? AND staff_no = ?", [id, me.staffNo])
    return c.json(m)
  })
  .post('/:id/star', validate('json', toggle), async (c) => {
    const me = c.get('staff')
    const r = await exec('UPDATE notification SET starred = ? WHERE id = ? AND staff_no = ?', [c.req.valid('json').on ? 1 : 0, parseId(c.req.param('id')), me.staffNo])
    if (!r.affectedRows) throw notFound('Message')
    return c.json({ ok: true })
  })
  .post('/:id/archive', validate('json', toggle), async (c) => {
    const me = c.get('staff')
    const on = c.req.valid('json').on
    const r = await exec(`UPDATE notification SET archived_at = ${on ? 'NOW()' : 'NULL'}, read_flag = IF(?, '1', read_flag) WHERE id = ? AND staff_no = ?`, [on ? 1 : 0, parseId(c.req.param('id')), me.staffNo])
    if (!r.affectedRows) throw notFound('Message')
    return c.json({ ok: true })
  })
  .post('/:id/read', validate('json', toggle), async (c) => {
    const me = c.get('staff')
    const on = c.req.valid('json').on
    const r = await exec(`UPDATE notification SET read_flag = ?, read_at = ${on ? 'NOW()' : 'NULL'} WHERE id = ? AND staff_no = ?`, [on ? '1' : '0', parseId(c.req.param('id')), me.staffNo])
    if (!r.affectedRows) throw notFound('Message')
    return c.json({ ok: true })
  })

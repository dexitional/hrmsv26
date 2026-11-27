import { Hono } from 'hono'
import { requirePermission } from '../lib/auth'
import { auditAnalytics, listAudit } from '../lib/audit-query'

export const auditRoute = new Hono()
  .use('*', requirePermission('audit', 'view'))
  .use('*', async (c, next) => {
    c.header('cache-control', 'private, no-store')
    await next()
  })
  .get('/', async (c) => c.json(await listAudit(c.get('user'), c.req.query())))
  .get('/analytics', async (c) => c.json(await auditAnalytics(c.get('user'), c.req.query())))

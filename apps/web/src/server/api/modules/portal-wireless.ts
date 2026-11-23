import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { audit } from '../lib/audit'
import { requireStaffUser } from '../lib/portal'
import { rateLimit } from '../lib/rate-limit'
import { validate } from '../lib/validate'
import { requestWirelessPasswordReset } from '../lib/wireless-reset'
export const portalWirelessRoute = new Hono()
  .use(requireStaffUser)
  .use(bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'The reset form is too large.' }, 413) }))
  .use(async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })
  .post(
    '/password-reset',
    validate('json', z.object({}).strict()),
    rateLimit('wireless-password-reset', 1, 60, (c) => String(c.get('staff').staffNo)),
    async (c) => {
      const staff = c.get('staff')
      const result = await requestWirelessPasswordReset(staff.uccMail)
      audit(
        null,
        'request',
        'wireless_password_reset',
        staff.staffNo,
        `Staff portal: ${staff.fullName} (${staff.staffNo}) requested wireless password reset instructions${staff.switchedBy ? ` via administrator ${staff.switchedBy.id}` : ''}`,
      )
      return c.json(result)
    },
  )

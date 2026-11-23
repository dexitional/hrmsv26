import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { recoveryIdentitySchema, recoveryPasswordSchema, recoveryVerifySchema } from '#/lib/email-recovery'
import { emailRecoveryService } from '../lib/email-recovery'
import { emailRecoveryStore } from '../lib/email-recovery-store'
import { recoveryAlertSender } from '../lib/email-recovery-alert'
import { gsuiteConfig, gsuiteDomain, gsuitePasswordChanger } from '../lib/gsuite'
import { notify } from '../lib/messaging'
import { audit } from '../lib/audit'
import { clientIp, rateLimit } from '../lib/rate-limit'
import { validate } from '../lib/validate'
import { AppError } from '../lib/errors'

const COOKIE = 'hrms_email_recovery'
const PATH = '/api/auth/recovery'
const enabled = () =>
  Boolean(
    gsuiteConfig() &&
    (process.env.MNOTIFY_API_KEY || process.env.SMSONLINEGH_API_KEY) &&
    (process.env.SESSION_SECRET?.length ?? 0) >= 32,
  )
const service = emailRecoveryService({
  store: emailRecoveryStore,
  enabled,
  domain: gsuiteDomain,
  changePassword: gsuitePasswordChanger(),
  sendAlert: recoveryAlertSender(),
  async sendCode(staff, code, key) {
    const results = await notify({
      kind: 'email_recovery',
      key: `email-recovery:${key}`,
      staffNo: staff.staffNo,
      phone: staff.phone,
      sms: `Your UCC institutional EMAIL password reset code is ${code}. Valid for 10 minutes. Do not share it. If you did not request this, contact IT.`,
      sensitive: true,
    })
    return results.some((result) => result.channel === 'sms' && result.status === 'sent')
  },
})
function bind(c: Context, value: string, maxAge: number) {
  setCookie(c, COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Strict',
    path: PATH,
    maxAge,
  })
}
export function createEmailRecoveryRoute(
  recovery: ReturnType<typeof emailRecoveryService> = service,
  isEnabled = enabled,
  recordSuccess = (staffNo: number) =>
    audit(
      null,
      'update',
      'institutional_email_password',
      staffNo,
      'Institutional email password reset after registered-phone verification',
    ),
) {
  return new Hono()
    .onError((error, c) => {
      if (error instanceof HTTPException) return error.getResponse()
      if (error instanceof AppError) return c.json({ error: error.message }, error.status)
      return c.json({ error: 'Recovery is temporarily unavailable. Please contact IT support.' }, 503)
    })
    .use(async (c, next) => {
      c.header('Cache-Control', 'no-store')
      await next()
    })
    .use(bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'The recovery form is too large.' }, 413) }))
    .get('/config', (c) => c.json({ enabled: isEnabled(), domain: gsuiteDomain() }))
    .post(
      '/request',
      rateLimit('email-recovery-request', 12, 900),
      validate('json', recoveryIdentitySchema),
      async (c) => {
        const { staffNo, email } = c.req.valid('json')
        const previous = getCookie(c, COOKIE) ?? ''
        const binding = /^[a-f0-9]{64}$/.test(previous) ? previous : randomBytes(32).toString('hex')
        bind(c, binding, 900)
        return c.json(await recovery.request({ staffNo: Number(staffNo), email }, binding, clientIp(c)))
      },
    )
    .post('/verify', rateLimit('email-recovery-verify', 30, 900), validate('json', recoveryVerifySchema), async (c) => {
      const { challenge, code } = c.req.valid('json')
      const binding = getCookie(c, COOKIE) ?? ''
      const result = await recovery.verify(challenge, code, binding)
      bind(c, binding, 300)
      return c.json(result)
    })
    .post(
      '/complete',
      rateLimit('email-recovery-complete', 10, 900),
      validate('json', recoveryPasswordSchema),
      async (c) => {
        const { grant, password } = c.req.valid('json')
        const binding = getCookie(c, COOKIE) ?? ''
        deleteCookie(c, COOKIE, { path: PATH })
        try {
          const staff = await recovery.complete(grant, password, binding)
          recordSuccess(staff.staffNo)
          return c.json({
            changed: true,
            message: 'Your institutional email password has been changed. Use your new password with Google sign-in.',
          })
        } catch (error) {
          if (error instanceof AppError) throw error
          // Recovery state errors must not expose stored hashes or credentials through application logs.
          throw new AppError('Recovery could not be completed. Request a fresh code or contact IT support.', 503)
        }
      },
    )
}

export const emailRecoveryRoute = createEmailRecoveryRoute()

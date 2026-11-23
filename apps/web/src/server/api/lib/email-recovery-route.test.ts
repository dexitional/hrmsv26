import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEmailRecoveryRoute } from '../modules/email-recovery'
import { AppError } from './errors'
import { recoveryAlertSender } from './email-recovery-alert'
import type { Notification } from './messaging'

function fixture() {
  const calls: { operation: string; binding: string }[] = []
  const service = {
    async request(_identity: { staffNo: number; email: string }, binding: string) {
      calls.push({ operation: 'request', binding })
      return { challenge: 'a'.repeat(64), message: 'Generic message', expiresIn: 600, retryAfter: 60 }
    },
    async verify(_challenge: string, _code: string, binding: string) {
      if (!binding) throw new AppError('Missing recovery session.', 401)
      calls.push({ operation: 'verify', binding })
      return {
        verified: true as const,
        grant: 'c'.repeat(64),
        email: 'staff@ucc.edu.gh',
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      }
    },
    async complete(_grant: string, _password: string, binding: string) {
      if (!binding) throw new AppError('Missing recovery session.', 401)
      calls.push({ operation: 'complete', binding })
      return { staffNo: 12345, email: 'staff@ucc.edu.gh' }
    },
  }
  let audited = 0
  return {
    calls,
    service,
    get audited() {
      return audited
    },
    app: createEmailRecoveryRoute(
      service,
      () => true,
      () => {
        audited++
      },
    ),
  }
}
function post(app: ReturnType<typeof createEmailRecoveryRoute>, path: string, body: unknown, cookie = '') {
  return app.request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-real-ip': 'test-route-' + Math.random() },
    body: JSON.stringify(body),
  })
}
test('public config contains only availability and domain', async () => {
  const f = fixture(),
    res = await f.app.request('/config')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { enabled: true, domain: 'ucc.edu.gh' })
})
test('identity mismatches return a warning without issuing a challenge', async () => {
  const f = fixture()
  f.service.request = async () => {
    throw new AppError('The institutional email does not match the staff number. No code has been sent.', 422)
  }
  const res = await post(f.app, '/request', { staffNo: '12345', email: 'wrong@ucc.edu.gh' })
  assert.equal(res.status, 422)
  const body = (await res.json()) as Record<string, unknown>
  assert.match(String(body.error), /No code has been sent/)
  assert.equal('challenge' in body, false)
  assert.equal(res.headers.get('cache-control'), 'no-store')
})
test('security alerts use both saved contacts and audit independent channel delivery results', async () => {
  const sent: Notification[] = []
  const logs: string[] = []
  const send = recoveryAlertSender(
    async (notification) => {
      sent.push(notification)
      if (notification.sms) throw new Error('SMS transport failed')
      return [{ channel: 'email', status: 'sent' }]
    },
    async (staffNo, summary) => {
      assert.equal(staffNo, 12345)
      logs.push(summary)
    },
  )
  await send({ staffNo: 12345, email: 'saved@ucc.edu.gh', phone: '233244000000', key: 'fixture:alert' })
  assert.equal(sent.length, 2)
  assert.equal(sent[0]!.phone, '233244000000')
  assert.equal(sent[1]!.email, 'saved@ucc.edu.gh')
  assert.match(sent[1]!.text!, /Five password recovery attempts/)
  assert.match(logs[0]!, /SMS: failed; registered institutional email: sent/)
})
test('only the staff pair is accepted, and the code session uses a scoped HttpOnly Strict cookie', async () => {
  const f = fixture()
  assert.equal(
    (await post(f.app, '/request', { staffNo: '12345', email: 'staff@ucc.edu.gh', phone: '0244000000' })).status,
    422,
  )
  assert.equal(f.calls.length, 0)
  const res = await post(f.app, '/request', { staffNo: '12345', email: 'staff@ucc.edu.gh' })
  assert.equal(res.status, 200)
  const cookie = res.headers.get('set-cookie')!
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Strict/i)
  assert.match(cookie, /Path=\/api\/auth\/recovery/i)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.match(f.calls[0]!.binding, /^[a-f0-9]{64}$/)
  assert.ok(!cookie.includes('hrms_staff=') && !cookie.includes('hrms_session='))
})
test('confirmation and acknowledgement are required before any password submission', async () => {
  const f = fixture(),
    body = {
      grant: 'c'.repeat(64),
      password: 'Fixture-password!42',
      confirm: 'Fixture-password!42',
      acknowledged: true,
    }
  for (const change of [{ acknowledged: false }, { confirm: 'wrong' }, { email: 'victim@ucc.edu.gh' }])
    assert.equal((await post(f.app, '/complete', { ...body, ...change })).status, 422)
  assert.equal(f.calls.length, 0)
  const cookie = 'hrms_email_recovery=' + 'b'.repeat(64)
  const res = await post(f.app, '/complete', body, cookie)
  assert.equal(res.status, 200)
  assert.equal(f.audited, 1)
  assert.match(res.headers.get('set-cookie')!, /Max-Age=0/)
  assert.equal(((await res.json()) as { changed: boolean }).changed, true)
})
test('missing browser binding fails verification without granting a login session', async () => {
  const f = fixture(),
    res = await post(f.app, '/verify', { challenge: 'a'.repeat(64), code: '123456' })
  assert.equal(res.status, 401)
  assert.equal(f.calls.length, 0)
  assert.equal(res.headers.get('set-cookie'), null)
})
test('oversized requests and unexpected internal errors do not expose credentials', async () => {
  const f = fixture()
  assert.equal((await post(f.app, '/request', { staffNo: '12345', email: 'a'.repeat(5000) })).status, 413)
  f.service.request = async () => {
    throw new Error('database error with sensitive fields')
  }
  const res = await post(f.app, '/request', { staffNo: '12345', email: 'staff@ucc.edu.gh' })
  assert.equal(res.status, 503)
  assert.ok(!(await res.text()).includes('sensitive fields'))
})

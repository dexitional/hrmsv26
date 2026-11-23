import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gsuitePasswordChanger } from './gsuite'
import { recoveryIdentitySchema, recoveryPasswordSchema } from '#/lib/email-recovery'

const settings = {
  clientEmail: 'fixture@project.iam.gserviceaccount.com',
  privateKey: 'unused-test-key',
  delegatedAdmin: 'recovery-admin@ucc.edu.gh',
  domain: 'ucc.edu.gh',
}
const user = {
  id: 'user-123',
  primaryEmail: 'staff@ucc.edu.gh',
  isAdmin: false,
  isDelegatedAdmin: false,
  suspended: false,
  archived: false,
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
function fixture(responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} })
    const r = responses.shift()
    if (r instanceof Error) throw r
    assert.ok(r)
    return r
  }
  return {
    calls,
    change: gsuitePasswordChanger(
      () => settings,
      async () => 'test-bearer',
      fetcher,
    ),
  }
}
test('updates only the verified primary Google user with no credential fields in the response', async () => {
  const f = fixture([json(user), json({ id: user.id })])
  await f.change('staff@ucc.edu.gh', 'Fixture-password!42')
  assert.equal(f.calls.length, 2)
  assert.match(f.calls[0]!.url, /staff%40ucc.edu.gh\?projection=full/)
  assert.equal(f.calls[1]!.url, 'https://admin.googleapis.com/admin/directory/v1/users/user-123?fields=id')
  assert.equal(f.calls[1]!.init.method, 'PUT')
  assert.equal(f.calls[1]!.init.redirect, 'error')
  assert.deepEqual(JSON.parse(String(f.calls[1]!.init.body)), {
    password: 'Fixture-password!42',
    changePasswordAtNextLogin: false,
  })
})
test('refuses another domain and the delegated administrator before any network request', async () => {
  const f = fixture([])
  for (const email of ['staff@example.com', 'recovery-admin@ucc.edu.gh'])
    await assert.rejects(f.change(email, 'Fixture-password!42'), { status: 403 })
  assert.equal(f.calls.length, 0)
})
for (const [name, override] of Object.entries({
  alias: { primaryEmail: 'other@ucc.edu.gh' },
  superAdmin: { isAdmin: true },
  delegatedAdmin: { isDelegatedAdmin: true },
  suspended: { suspended: true },
  archived: { archived: true },
  missingPrivilegeInformation: { isAdmin: undefined },
})) {
  test(`does not change a protected or mismatched account: ${name}`, async () => {
    const f = fixture([json({ ...user, ...override })])
    await assert.rejects(f.change('staff@ucc.edu.gh', 'Fixture-password!42'), { status: 403 })
    assert.equal(f.calls.length, 1)
  })
}
test('policy failures, service failures, redirects and unexpected success bodies never retry the password write', async () => {
  for (const response of [
    json({}, 400),
    json({}, 403),
    json({}, 500),
    json({ id: 'wrong-user' }),
    new Response(null, { status: 302, headers: { location: 'https://outside.example' } }),
    new Error('error containing credentials'),
  ]) {
    const f = fixture([json(user), response])
    await assert.rejects(f.change('staff@ucc.edu.gh', 'Fixture-password!42'), (e) => {
      assert.ok(e instanceof Error)
      assert.ok(!e.message.includes('Fixture-password') && !e.message.includes('credentials'))
      return true
    })
    assert.equal(f.calls.length, 2)
  }
})
test('OAuth failures are sanitized without exposing assertions or keys', async () => {
  let count = 0
  const change = gsuitePasswordChanger(
    () => settings,
    async () => {
      throw new Error('private-key-with-secret')
    },
    async () => {
      count++
      throw new Error('unexpected')
    },
  )
  await assert.rejects(change('staff@ucc.edu.gh', 'Fixture-password!42'), (e) => {
    assert.ok(e instanceof Error)
    assert.ok(!e.message.includes('private-key'))
    return true
  })
  assert.equal(count, 0)
})
test('missing configuration cannot reset a password', async () => {
  await assert.rejects(gsuitePasswordChanger(() => null)('staff@ucc.edu.gh', 'Fixture-password!42'), { status: 503 })
})
test('recovery schemas require both identifiers, matching passwords and explicit email-password acknowledgement', () => {
  assert.equal(recoveryIdentitySchema.safeParse({ staffNo: '12345', email: 'Staff@ucc.edu.gh' }).success, true)
  assert.equal(
    recoveryIdentitySchema.safeParse({ staffNo: '12345', email: 'staff@ucc.edu.gh', phone: 'attacker-phone' }).success,
    false,
  )
  const valid = {
    grant: 'a'.repeat(64),
    password: 'Fixture-password!42',
    confirm: 'Fixture-password!42',
    acknowledged: true,
  }
  assert.equal(recoveryPasswordSchema.safeParse(valid).success, true)
  for (const patch of [
    { acknowledged: false },
    { confirm: 'mismatch' },
    { password: 'short', confirm: 'short' },
    { password: ' '.repeat(15), confirm: ' '.repeat(15) },
    { email: 'victim@ucc.edu.gh' },
    { password: 'é'.repeat(15), confirm: 'é'.repeat(15) },
  ])
    assert.equal(recoveryPasswordSchema.safeParse({ ...valid, ...patch }).success, false)
})

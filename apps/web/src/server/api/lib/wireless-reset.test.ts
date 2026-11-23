import assert from 'node:assert/strict'
import { test } from 'node:test'
import { requestWirelessPasswordReset, wirelessEmail } from './wireless-reset'

const origin = 'https://selfservice.ucc.edu.gh'
const path = '/realms/ucc.edu.gh/login-actions/reset-credentials'
const action = `${origin}${path}?session_code=fresh-code&execution=choose-user&client_id=account&tab_id=fresh-tab`
const success = 'You should receive an email shortly with further instructions.'
const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', ...headers } })
const context = (data: object) =>
  `<script>const kcContext = ${JSON.stringify(data).replaceAll('<', '\\u003c')};</script><div id="root"></div>`
const start = (url = action) => context({ pageId: 'login-reset-password', url: { loginAction: url } })
const finish = (summary = success) => context({ pageId: 'info', message: { type: 'success', summary } })
type Call = { url: URL; init: RequestInit }
function sequence(responses: Array<Response | Error>) {
  const calls: Array<Call> = []
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: new URL(String(input)), init: init ?? {} })
    const response = responses.shift()
    if (response instanceof Error) throw response
    assert.ok(response, 'Unexpected extra request')
    return response
  }
  return { fetcher, calls }
}

// These tests use fake responses only: they never send a reset email.
test('obtains a fresh Keycloakify action, keeps its cookie and submits only the staff email', async () => {
  const mock = sequence([
    html(start(), { 'set-cookie': 'AUTH_SESSION_ID=one; Path=/realms/ucc.edu.gh/; Secure; HttpOnly' }),
    html(finish()),
  ])
  const result = await requestWirelessPasswordReset(' Staff.Name@UCC.EDU.GH ', mock.fetcher)
  assert.deepEqual(result, { requested: true, email: 'staff.name@ucc.edu.gh', message: success })
  assert.equal(mock.calls[0]!.url.pathname, '/realms/ucc.edu.gh/protocol/openid-connect/forgot-credentials')
  const sent = mock.calls[1]!
  assert.equal(sent.url.href, action)
  assert.equal(sent.init.method, 'POST')
  assert.equal(sent.init.redirect, 'manual')
  assert.equal(new URLSearchParams(String(sent.init.body)).get('username'), 'staff.name@ucc.edu.gh')
  assert.equal(new Headers(sent.init.headers).get('cookie'), 'AUTH_SESSION_ID=one')
})

test('supports the supplied HTML form, entities and hidden fields', async () => {
  const form = `<form method="post" id="kc-reset-password-form" action="${action.replaceAll('&', '&amp;')}"><input name="username" value="attacker@example.com"><input type="hidden" name="flow" value="one&amp;two"></form>`
  const mock = sequence([html(form), html(`<div class="alert alert-success"><span>${success}</span></div>`)])
  await requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher)
  assert.deepEqual(
    [...new URLSearchParams(String(mock.calls[1]!.init.body))],
    [
      ['flow', 'one&two'],
      ['username', 'staff@ucc.edu.gh'],
    ],
  )
})

test('reads context containing comments and functions without executing JavaScript', async () => {
  const page = `<script>const kcContext = { /* theme */ "pageId":"login-reset-password", "url":{"loginAction":${JSON.stringify(action)}}, "messagesPerField":{"get": function () { return "}"; }}, "ignored": "\\\"" }; throw new Error('never execute');</script>`
  const mock = sequence([html(page), html(finish())])
  assert.equal((await requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher)).requested, true)
})

test('carries cookies across redirects and changes POST to GET after a 302', async () => {
  const mock = sequence([
    new Response(null, {
      status: 302,
      headers: {
        location: `${path}?client_id=account`,
        'set-cookie': 'AUTH_SESSION_ID=one; Path=/realms/ucc.edu.gh/; Secure',
      },
    }),
    html(start()),
    new Response(null, { status: 302, headers: { location: '/realms/ucc.edu.gh/login-actions/info' } }),
    html(finish()),
  ])
  await requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher)
  assert.equal(new Headers(mock.calls[1]!.init.headers).get('cookie'), 'AUTH_SESSION_ID=one')
  assert.equal(mock.calls[2]!.init.method, 'POST')
  assert.equal(mock.calls[3]!.init.method, 'GET')
  assert.equal(mock.calls[3]!.init.body, undefined)
})

test('never reuses cookies across staff reset attempts', async () => {
  const first = sequence([html(start(), { 'set-cookie': 'AUTH_SESSION_ID=first; Path=/; Secure' }), html(finish())])
  const second = sequence([html(start()), html(finish())])
  await requestWirelessPasswordReset('first@ucc.edu.gh', first.fetcher)
  await requestWirelessPasswordReset('second@ucc.edu.gh', second.fetcher)
  assert.equal(new Headers(second.calls[0]!.init.headers).get('cookie'), null)
  assert.equal(new Headers(second.calls[1]!.init.headers).get('cookie'), null)
})

for (const target of [
  'https://outside.example/steal',
  'http://selfservice.ucc.edu.gh/realms/ucc.edu.gh/login-actions/reset-credentials',
  `${origin}/realms/another/login-actions/reset-credentials`,
]) {
  test(`blocks an untrusted form action: ${target}`, async () => {
    const mock = sequence([html(start(target))])
    await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), { status: 502 })
    assert.equal(mock.calls.length, 1)
  })
}

test('blocks an off-site redirect before forwarding the email or cookies', async () => {
  const mock = sequence([
    html(start()),
    new Response(null, { status: 307, headers: { location: 'https://outside.example/steal' } }),
  ])
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), { status: 502 })
  assert.equal(mock.calls.length, 2)
})

test('rejects expired/incomplete forms without submitting', async () => {
  for (const page of [
    start(`${origin}${path}?client_id=account`),
    context({ pageId: 'error', message: { type: 'error', summary: 'Session expired' } }),
  ]) {
    const mock = sequence([html(page)])
    await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), { status: 502 })
    assert.equal(mock.calls.length, 1)
  }
})

test('surfaces sanitized service errors and never mistakes HTTP 200 for success', async () => {
  for (const page of [
    context({
      pageId: 'info',
      message: { type: 'error', summary: '<b>Unable to send email</b><script>alert(1)</script>' },
    }),
    '<span id="input-error-username">Unable to send email</span>',
  ]) {
    const mock = sequence([html(start()), html(page)])
    await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), {
      status: 422,
      message: 'Unable to send email',
    })
  }
  for (const page of [start(), '<html>Unexpected page</html>', context({ pageId: 'info' })]) {
    await assert.rejects(
      requestWirelessPasswordReset('staff@ucc.edu.gh', sequence([html(start()), html(page)]).fetcher),
      { status: 502 },
    )
  }
})

test('does not bypass CAPTCHA and does not POST the challenge', async () => {
  const mock = sequence([
    html(context({ pageId: 'login-reset-password', url: { loginAction: action }, recaptchaRequired: true })),
  ])
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), { status: 409 })
  assert.equal(mock.calls.length, 1)
})

test('limits redirects and HTML response size', async () => {
  const loop = sequence(
    Array.from({ length: 8 }, () => new Response(null, { status: 302, headers: { location: path } })),
  )
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', loop.fetcher), { status: 502 })
  assert.equal(loop.calls.length, 8)
  const large = sequence([html('x'.repeat(512 * 1024 + 1))])
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', large.fetcher), { status: 502 })
})

test('reports upstream failures without leaking URLs and never automatically retries a POST', async () => {
  const mock = sequence([html(start()), new Error(`Network problem: ${action}`)])
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', mock.fetcher), (error: unknown) => {
    assert.ok(error instanceof Error)
    assert.match(error.message, /Check your inbox/)
    assert.doesNotMatch(error.message, /fresh-code/)
    return true
  })
  assert.equal(mock.calls.length, 2)
  const limited = sequence([new Response(null, { status: 429 })])
  await assert.rejects(requestWirelessPasswordReset('staff@ucc.edu.gh', limited.fetcher), { status: 429 })
})

test('rejects missing and non-institutional emails before contacting self-service', async () => {
  for (const email of [
    null,
    '',
    'staff@example.com',
    'staff@ucc.edu.gh.attacker.com',
    'a@b@ucc.edu.gh',
    'staff\r\n@ucc.edu.gh',
  ]) {
    const mock = sequence([])
    await assert.rejects(requestWirelessPasswordReset(email, mock.fetcher), { status: 422 })
    assert.equal(mock.calls.length, 0)
  }
  assert.equal(wirelessEmail(' PERSON@UCC.EDU.GH '), 'person@ucc.edu.gh')
})

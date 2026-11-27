// Local, isolated database; authentication tests never send SMS, email or contact Google.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import bcrypt from 'bcryptjs'
import { Hono } from 'hono'
import { closePool } from '@hrms/db'
import type { SessionUser } from '#/server/session-core'
import { signSessionToken } from '#/server/session-core'
import { authRoute } from '../modules/auth'
import { portalAuthRoute } from '../modules/portal-auth'
import { auditRoute } from '../modules/audit'
import { errorHandler } from './errors'
import { recordLogin } from './login-audit'
import { auditAnalytics, listAudit } from './audit-query'
import { exec, one, scalar } from './db'

const database = `hrms_audit_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const actor: SessionUser = {
  id: 1,
  fullName: 'HR Admin',
  email: 'admin@example.com',
  role: 'administrator',
  staffNo: 13832,
  avatarUrl: null,
  hasPassword: true,
}
const migration = (name: string) => readFileSync(`../../packages/db/migrations/${name}`, 'utf8')
const app = new Hono()
  .onError(errorHandler)
  .route('/auth', authRoute)
  .route('/portal/auth', portalAuthRoute)
  .route('/audit', auditRoute)
const range = { from: '2026-11-01', to: '2026-11-30' }
const password = 'Fixture-only-Password-9341'
const code = '654321'
function post(path: string, body: unknown, cookie = '') {
  return app.request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': `fixture-${randomBytes(4).toString('hex')}`, cookie },
    body: JSON.stringify(body),
  })
}

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  admin = await mysql.createConnection({ uri: uri.href, multipleStatements: true })
  await admin.query(`CREATE DATABASE \`${database}\``)
  await admin.query(`USE \`${database}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  process.env.SESSION_SECRET = 'isolated-audit-fixture-session-secret-12345678'
  process.env.GOOGLE_CLIENT_ID = 'fixture-client'
  process.env.GOOGLE_CLIENT_SECRET = 'fixture-secret'
  await exec(migration('0001_create_hrms_users.sql'))
  await exec(migration('0002_create_hrms_audit_logs.sql'))
  await exec(migration('0052_audit_login_metadata.sql'))
  await exec(migration('0055_admin_session_version.sql'))
  await exec(migration('0056_admin_login_failures.sql'))
  await exec(`CREATE TABLE staff (staff_no INT PRIMARY KEY,title VARCHAR(20),fname VARCHAR(100),mname VARCHAR(100),lname VARCHAR(100),
    phone VARCHAR(20),email VARCHAR(150),ucc_mail VARCHAR(150),staff_status VARCHAR(50),flag_delete INT DEFAULT 0) ENGINE=InnoDB`)
  await exec(`CREATE TABLE hrms_staff_logins (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,staff_no INT,
    method ENUM('google','code','admin','dev','switch'),ip VARCHAR(64),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`)
  await exec(`CREATE TABLE hrms_staff_codes (id INT AUTO_INCREMENT PRIMARY KEY,staff_no INT,code_hash CHAR(64),expires_at DATETIME,
    attempts INT DEFAULT 0,used_at DATETIME,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`)
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  for (const table of ['hrms_audit_logs', 'hrms_staff_logins', 'hrms_staff_codes', 'hrms_login_failures', 'hrms_users', 'staff'])
    await exec(`DELETE FROM ${table}`)
  await exec(
    "INSERT INTO hrms_users (id,full_name,email,role,staff_no,password_hash) VALUES (1,'HR Admin','admin@example.com','administrator',13832,?),(2,'HR Officer','officer@example.com','hr_officer',13833,?)",
    [await bcrypt.hash(password, 4), await bcrypt.hash(password, 4)],
  )
  await exec(
    "INSERT INTO staff (staff_no,fname,lname,ucc_mail,staff_status) VALUES (13832,'AMA','MENSAH','ama@ucc.edu.gh','PERMANENT'),(13833,'KOJO','SMITH','kojo@ucc.edu.gh','PERMANENT')",
  )
})

async function fixtures() {
  await recordLogin({ audience: 'admin', method: 'password', outcome: 'success', userId: 1 }, '127.0.0.1')
  await recordLogin({ audience: 'staff', method: 'code', outcome: 'success', staffNo: 13833 }, '127.0.0.2')
  await recordLogin(
    { audience: 'staff', method: 'code', outcome: 'failure', staffNo: 13833, reason: 'Invalid code' },
    '127.0.0.3',
  )
  await recordLogin({ audience: 'staff', method: 'switch', outcome: 'success', staffNo: 13833, userId: 1 }, '127.0.0.1')
  await recordLogin({ audience: 'admin', method: 'google', outcome: 'success', userId: 2 }, '127.0.0.4')
  await recordLogin({ audience: 'admin', method: 'session', outcome: 'success', userId: 1, logout: true }, '127.0.0.1')
  await exec("UPDATE hrms_audit_logs SET created_at='2026-11-23 09:15:00'")
}

test('staff successes retain legacy history and link one audit row; failed attempts do not create successful legacy logins', async () => {
  await recordLogin({ audience: 'staff', method: 'code', outcome: 'success', staffNo: 13833 }, '127.0.0.1')
  await recordLogin({ audience: 'staff', method: 'code', outcome: 'failure', staffNo: 13833 }, '127.0.0.1')
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_staff_logins'), 1)
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 2)
  assert.ok(await scalar("SELECT staff_login_id FROM hrms_audit_logs WHERE action='login'"))
  await exec(
    `CREATE TRIGGER audit_fail BEFORE INSERT ON hrms_audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Fixture audit failure'`,
  )
  try {
    await assert.rejects(
      recordLogin({ audience: 'staff', method: 'google', outcome: 'success', staffNo: 13833 }, 'local'),
    )
    assert.equal(await scalar('SELECT COUNT(*) FROM hrms_staff_logins'), 1)
  } finally {
    await exec('DROP TRIGGER audit_fail')
  }
})

test('analytics and searches share filters, separate switches/logout from logins, and include empty days', async () => {
  await fixtures()
  const all = await auditAnalytics(actor, { ...range, view: 'logins' })
  assert.deepEqual(all.totals, { events: 6, successful: 3, failed: 1, staff: 2, exits: 0, switched: 1 })
  assert.equal(all.daily.length, 30)
  assert.equal(all.daily[0]?.events, 0)
  assert.equal(all.hours[0]?.weekday, 0)
  assert.equal(all.hours[0]?.hour, 9)
  assert.equal(all.hours[0]?.count, 4)
  for (const q of ['13833', 'Kojo Smith', 'kojo@ucc.edu.gh']) {
    const filter = { ...range, q }
    const list = await listAudit(actor, filter)
    assert.equal(list.total, 4)
    assert.equal((await auditAnalytics(actor, filter)).totals?.events, list.total)
  }
  assert.equal(
    (await listAudit(actor, { ...range, staffNo: 13833, audience: 'staff', method: 'code', outcome: 'failure' })).total,
    1,
  )
  assert.equal((await listAudit(actor, { ...range, q: "' OR 1=1 --" })).total, 0)
  assert.equal((await listAudit(actor, { ...range, q: '%' })).total, 0)
})

test('permission and own-activity restrictions apply to rows and every aggregate', async () => {
  await fixtures()
  const officer = { ...actor, id: 2, role: 'hr_officer' as const }
  assert.equal((await listAudit(officer, range)).total, 1)
  assert.equal((await auditAnalytics(officer, range)).totals?.events, 1)
  assert.equal((await auditAnalytics(officer, { ...range, staffNo: 13832 })).totals?.events, 0)
  await assert.rejects(listAudit({ ...actor, role: 'viewer' }, range), { status: 403 })
  await assert.rejects(auditAnalytics({ ...actor, role: 'viewer' }, range), { status: 403 })
  assert.equal((await app.request('/audit/analytics')).status, 401)
  const cookie = `hrms_session=${await signSessionToken(2)}`
  const response = await app.request('/audit/analytics?from=2026-11-01&to=2026-11-30', { headers: { cookie } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal((await response.json()).totals.events, 1)
})

test('date boundaries include the last day, pagination is stable and invalid filters are rejected', async () => {
  await fixtures()
  await exec("UPDATE hrms_audit_logs SET created_at='2026-11-30 23:59:59' WHERE action='login_failed'")
  const first = await listAudit(actor, { ...range, pageSize: 2 })
  const next = await listAudit(actor, { ...range, pageSize: 2, page: 2 })
  assert.equal(first.total, 6)
  assert.equal(first.data[0]?.action, 'login_failed')
  assert.ok(!first.data.some((row) => next.data.some((other) => row.id === other.id)))
  for (const filter of [
    { from: '2026-02-30' },
    { from: '2026-11-30', to: '2026-11-01' },
    { from: '2020-01-01', to: '2026-01-01' },
    { method: 'bad' },
    { page: 0 },
  ])
    await assert.rejects(listAudit(actor, filter), { status: 422 })
})

test('historical staff logins are imported once with their original timestamps', async () => {
  await exec(
    "INSERT INTO hrms_staff_logins (staff_no,method,ip,created_at) VALUES (13833,'google','127.0.0.1','2026-01-02 10:11:12')",
  )
  await admin!.query(migration('0053_audit_login_history.sql'))
  await admin!.query(migration('0053_audit_login_history.sql'))
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 1)
  const entry = await one('SELECT * FROM hrms_audit_logs')
  assert.equal(entry?.createdAt, '2026-01-02 10:11:12')
  assert.equal(entry?.staffNo, 13833)
  assert.equal(entry?.action, 'login')
})

test('admin password success, failure, unknown account and logout are logged without credentials', async () => {
  const success = await post('/auth/login', { email: 'admin@example.com', password })
  assert.equal(success.status, 200)
  const cookie = success.headers.get('set-cookie')!.split(';')[0]!
  assert.ok(cookie.startsWith('hrms_session='))
  assert.equal((await post('/auth/login', { email: 'admin@example.com', password: 'wrong-password' })).status, 401)
  assert.equal((await post('/auth/login', { email: 'unknown@example.com', password: 'wrong-password' })).status, 401)
  assert.equal((await post('/auth/logout', {}, cookie)).status, 200)
  assert.equal(await scalar("SELECT COUNT(*) FROM hrms_audit_logs WHERE action='login'"), 1)
  assert.equal(await scalar("SELECT COUNT(*) FROM hrms_audit_logs WHERE action='login_failed'"), 2)
  assert.equal(await scalar("SELECT COUNT(*) FROM hrms_audit_logs WHERE action='logout'"), 1)
  const logs = JSON.stringify((await listAudit(actor, {})).data)
  assert.ok(!logs.includes(password) && !logs.includes('wrong-password') && !logs.includes('unknown@example.com'))
})

test('staff code failures and success are logged; reusing a consumed code cannot produce another success', async () => {
  const hash = createHash('sha256').update(`13833:${code}:${process.env.SESSION_SECRET}`).digest('hex')
  await exec('INSERT INTO hrms_staff_codes (staff_no,code_hash,expires_at) VALUES (13833,?,NOW()+INTERVAL 10 MINUTE)', [
    hash,
  ])
  assert.equal((await post('/portal/auth/verify', { identifier: '13833', code: '000000' })).status, 401)
  const result = await post('/portal/auth/verify', { identifier: '13833', code })
  assert.equal(result.status, 200)
  assert.match(result.headers.get('set-cookie')!, /hrms_staff=/)
  assert.equal((await post('/portal/auth/verify', { identifier: '13833', code })).status, 401)
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_staff_logins'), 1)
  assert.equal(await scalar("SELECT COUNT(*) FROM hrms_audit_logs WHERE action='login_failed'"), 2)
  assert.ok(!JSON.stringify((await listAudit(actor, {})).data).includes(code))
})

test('Google callback failures are logged without storing OAuth tokens or authorization codes', async () => {
  const response = await app.request('/auth/google/callback?state=bad&code=secret-authorization-code')
  assert.equal(response.status, 302)
  const row = await one('SELECT * FROM hrms_audit_logs')
  assert.equal(row?.method, 'google')
  assert.equal(row?.outcome, 'failure')
  assert.match(row?.summary, /invalid_state/)
  assert.ok(!JSON.stringify(row).includes('secret-authorization-code'))
})

test('malformed sign-in requests are logged once without their submitted values', async () => {
  const response = await post('/auth/login', { email: 'invalid-email-secret', password: 'secret-payload' })
  assert.equal(response.status, 422)
  const row = await one('SELECT * FROM hrms_audit_logs')
  assert.equal(row?.action, 'login_failed')
  assert.equal(row?.summary.includes('secret'), false)
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 1)
})

test('admin Google sign-in records a verified account without persisting the token', async () => {
  const originalFetch = globalThis.fetch
  const token =
    'fixture.' +
    Buffer.from(
      JSON.stringify({
        aud: 'fixture-client',
        iss: 'https://accounts.google.com',
        sub: 'fixture-sub',
        email: 'admin@example.com',
        email_verified: true,
      }),
    ).toString('base64url') +
    '.signature'
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ id_token: token }), { headers: { 'content-type': 'application/json' } })
  try {
    const response = await app.request('/auth/google/callback?state=fixture-state&code=fixture-auth-code', {
      headers: { cookie: 'hrms_oauth=fixture-state|/admin|admin' },
    })
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), '/admin')
    assert.match(response.headers.get('set-cookie')!, /hrms_session=/)
    const row = await one('SELECT * FROM hrms_audit_logs')
    assert.equal(row?.action, 'login')
    assert.equal(row?.method, 'google')
    assert.equal(row?.userId, 1)
    assert.ok(!JSON.stringify(row).includes(token))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('rate-limited login attempts are recorded without duplicating validation failures', async () => {
  const ip = `rate-fixture-${randomBytes(4).toString('hex')}`
  let response: Response | undefined
  for (let attempt = 0; attempt < 21; attempt++) {
    response = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': ip },
      body: '{}',
    })
  }
  assert.equal(response?.status, 429)
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 21)
  assert.equal(await scalar("SELECT COUNT(*) FROM hrms_audit_logs WHERE summary LIKE '%Rate limited%'"), 1)
})

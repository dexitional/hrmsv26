// Explicit local integration suite: creates and drops its own isolated database.
// No existing HR rows, SMS gateways or Google accounts are modified.
import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { exec, one } from './db'
import { notify } from './messaging'
import { emailRecoveryStore } from './email-recovery-store'
import { emailRecoveryService, recoveryHash } from './email-recovery'
import type { RecoveryStaff, RecoveryAlert } from './email-recovery'

const database = `hrms_recovery_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const owner = { staffNo: 12345, email: 'fixture.staff@ucc.edu.gh' }
const binding = 'b'.repeat(64)
let now = Date.now()
let sent: { staff: RecoveryStaff; code: string }[] = []
let changed: string[] = []
let alerts: RecoveryAlert[] = []
let smsWorks = true
let googleWorks = true
const makeService = () =>
  emailRecoveryService({
    store: emailRecoveryStore,
    enabled: () => true,
    domain: () => 'ucc.edu.gh',
    secret: () => 'test-recovery-secret-with-more-than-32-chars',
    now: () => now,
    async sendAlert(alert) {
      alerts.push(alert)
    },
    async sendCode(staff, code) {
      sent.push({ staff, code })
      return smsWorks
    },
    async changePassword(email) {
      changed.push(email)
      if (!googleWorks) throw new Error('simulated upstream failure')
    },
  })
before(async () => {
  const values = parse(readFileSync('.env'))
  const uri = new URL(values.DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname))
    throw new Error('Integration tests require a local MySQL server.')
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec(
    'CREATE TABLE staff (staff_no INT PRIMARY KEY, ucc_mail VARCHAR(254), phone VARCHAR(20), staff_status VARCHAR(30), flag_delete TINYINT DEFAULT 0) ENGINE=InnoDB',
  )
  await exec(readFileSync('../../packages/db/migrations/0050_email_password_recovery.sql', 'utf8'))
  await exec(readFileSync('../../packages/db/migrations/0051_email_recovery_failures.sql', 'utf8'))
  await exec(readFileSync('../../packages/db/migrations/0002_create_hrms_audit_logs.sql', 'utf8'))
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  await exec('DELETE FROM hrms_email_recovery')
  await exec('DELETE FROM hrms_email_recovery_failures')
  await exec('DELETE FROM hrms_audit_logs')
  await exec('DELETE FROM staff')
  await exec("INSERT INTO staff (staff_no,ucc_mail,phone,staff_status) VALUES (?,?,'0244000000','PERMANENT')", [
    owner.staffNo,
    owner.email,
  ])
  now = Date.now()
  sent = []
  changed = []
  alerts = []
  smsWorks = true
  googleWorks = true
})
test('requires both record identifiers and sends only to the normalized registered phone', async () => {
  const service = makeService()
  await assert.rejects(service.request({ ...owner, email: 'another@ucc.edu.gh' }, binding), {
    status: 422,
    message: /does not match/,
  })
  assert.equal(sent.length, 0)
  const valid = await service.request(owner, binding)
  assert.equal(sent.length, 1)
  assert.equal(sent[0]!.staff.phone, '233244000000')
  assert.equal('code' in valid, false)
  const row = await one<{ codeHash: string; browserHash: string }>(
    'SELECT code_hash,browser_hash FROM hrms_email_recovery',
  )
  assert.notEqual(row!.codeHash, sent[0]!.code)
  assert.notEqual(row!.browserHash, binding)
  const verified = await service.verify(valid.challenge, sent[0]!.code, binding)
  assert.equal(verified.email, owner.email)
  await makeService().complete(verified.grant, 'Fixture-password!42', binding)
  assert.deepEqual(changed, [owner.email])
  await assert.rejects(service.complete(verified.grant, 'Fixture-password!42', binding), { status: 401 })
  await assert.rejects(service.verify(valid.challenge, sent[0]!.code, binding), { status: 401 })
})
test('warns on inactive, unknown or mismatched staff details without disclosing registered contacts', async () => {
  const service = makeService()
  await exec("UPDATE staff SET staff_status='RETIRED'")
  await assert.rejects(service.request(owner, binding), { status: 422 })
  await assert.rejects(service.request({ ...owner, staffNo: 99999 }, binding), { status: 422 })
  await exec("UPDATE staff SET staff_status='PERMANENT',phone=NULL")
  await service.request(owner, binding)
  await assert.rejects(service.request({ ...owner, email: 'fixture@example.com' }, binding), { status: 422 })
  assert.equal(sent.length, 0)
})
test('five mismatches trigger one alert to HR contacts across concurrent workers and browsers', async () => {
  const requests = Array.from({ length: 8 }, (_, index) =>
    makeService().request({ ...owner, email: `wrong${index}@example.com` }, String(index).repeat(64), '192.0.2.1'),
  )
  const results = await Promise.allSettled(requests)
  assert.equal(results.filter((r) => r.status === 'rejected' && r.reason.status === 422).length, 8)
  assert.equal(sent.length, 0)
  assert.equal(alerts.length, 1)
  assert.deepEqual(alerts[0], {
    staffNo: owner.staffNo,
    email: owner.email,
    phone: '233244000000',
    key: `email-recovery-alert:${owner.staffNo}:${now}`,
  })
  assert.equal(
    (await one<{ n: number }>('SELECT COUNT(*) n FROM hrms_audit_logs WHERE entity_id=? AND ip=?', [
      owner.staffNo,
      '192.0.2.1',
    ]))!.n,
    8,
  )
  assert.equal((await one<{ n: number }>('SELECT COUNT(*) n FROM hrms_email_recovery'))!.n, 0)
  // A mismatch must not lock out a legitimate owner.
  await makeService().request({ ...owner, email: `  ${owner.email.toUpperCase()}  ` }, binding)
  assert.equal(sent.length, 1)
})
test('alerts only on the fifth mismatch and resets the failure window after fifteen minutes', async () => {
  const fail = () =>
    assert.rejects(makeService().request({ ...owner, email: 'wrong@ucc.edu.gh' }, binding), { status: 422 })
  for (let i = 0; i < 4; i++) await fail()
  assert.equal(alerts.length, 0)
  await fail()
  assert.equal(alerts.length, 1)
  await fail()
  assert.equal(alerts.length, 1)
  now += 900001
  for (let i = 0; i < 4; i++) await fail()
  assert.equal(alerts.length, 1)
  await fail()
  assert.equal(alerts.length, 2)
  assert.notEqual(alerts[0]!.key, alerts[1]!.key)
})
test('missing phone does not suppress the registered email alert; unknown staff never trigger delivery', async () => {
  await exec('UPDATE staff SET phone=NULL')
  for (let i = 0; i < 5; i++) {
    await assert.rejects(makeService().request({ ...owner, email: 'wrong@ucc.edu.gh' }, binding), { status: 422 })
    await assert.rejects(makeService().request({ ...owner, staffNo: 99999 }, binding), { status: 422 })
  }
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0]!.email, owner.email)
  assert.equal(alerts[0]!.phone, null)
  assert.equal(sent.length, 0)
})
test('enforces a shared resend cooldown and three sends per fifteen minutes across workers', async () => {
  await Promise.all([makeService().request(owner, binding), makeService().request(owner, binding)])
  assert.equal(sent.length, 1)
  now += 60001
  await makeService().request(owner, binding)
  now += 60001
  await makeService().request(owner, binding)
  now += 60001
  await makeService().request(owner, binding)
  assert.equal(sent.length, 3)
  now += 900001
  await makeService().request(owner, binding)
  assert.equal(sent.length, 4)
})
test('locks the code after five wrong attempts even when requests race', async () => {
  const service = makeService()
  const r = await service.request(owner, binding)
  const correct = sent[0]!.code
  const wrong = correct === '000000' ? '111111' : '000000'
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => service.verify(r.challenge, wrong, binding)))
  assert.equal(
    results.every((r) => r.status === 'rejected'),
    true,
  )
  const row = await one<{ attempts: number; codeHash: string | null; stage: string }>(
    'SELECT attempts,code_hash,stage FROM hrms_email_recovery',
  )
  assert.equal(row!.attempts, 5)
  assert.equal(row!.codeHash, null)
  assert.equal(row!.stage, 'failed')
  await assert.rejects(service.verify(r.challenge, correct, binding), { status: 401 })
})
test('binds both the code and reset grant to the requesting browser', async () => {
  const s = makeService(),
    r = await s.request(owner, binding)
  await assert.rejects(s.verify(r.challenge, sent[0]!.code, 'c'.repeat(64)), { status: 401 })
  const v = await s.verify(r.challenge, sent[0]!.code, binding)
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', 'c'.repeat(64)), { status: 401 })
  await s.complete(v.grant, 'Fixture-password!42', binding)
  assert.equal(changed.length, 1)
})
test('codes expire after ten minutes and grants after five minutes', async () => {
  const s = makeService(),
    r = await s.request(owner, binding)
  now += 600001
  await assert.rejects(s.verify(r.challenge, sent[0]!.code, binding), { status: 401 })
  const fresh = await s.request(owner, binding),
    v = await s.verify(fresh.challenge, sent[1]!.code, binding)
  now += 300001
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', binding), { status: 401 })
  assert.equal(changed.length, 0)
})
test('new codes invalidate earlier codes and verified grants', async () => {
  const s = makeService(),
    a = await s.request(owner, binding),
    code = sent[0]!.code
  now += 60001
  const b = await s.request(owner, binding)
  await assert.rejects(s.verify(a.challenge, code, binding), { status: 401 })
  const v = await s.verify(b.challenge, sent[1]!.code, binding)
  now += 60001
  await s.request(owner, binding)
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', binding), { status: 401 })
})
test('failed SMS delivery produces no usable code', async () => {
  smsWorks = false
  const s = makeService(),
    r = await s.request(owner, binding)
  await assert.rejects(s.verify(r.challenge, sent[0]!.code, binding), { status: 401 })
  const row = await one<{ stage: string; codeHash: string | null }>('SELECT stage,code_hash FROM hrms_email_recovery')
  assert.equal(row!.stage, 'failed')
  assert.equal(row!.codeHash, null)
})
test('staff phone, email or active-status changes invalidate recovery before verification and completion', async () => {
  const s = makeService(),
    r = await s.request(owner, binding)
  await exec("UPDATE staff SET phone='0244111111'")
  await assert.rejects(s.verify(r.challenge, sent[0]!.code, binding), { status: 401 })
  now += 60001
  const fresh = await s.request(owner, binding),
    v = await s.verify(fresh.challenge, sent[1]!.code, binding)
  await exec("UPDATE staff SET ucc_mail='changed@ucc.edu.gh'")
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', binding), { status: 401 })
  assert.equal(changed.length, 0)
})
test('only one worker can consume a verified grant', async () => {
  const s = makeService(),
    r = await s.request(owner, binding),
    v = await s.verify(r.challenge, sent[0]!.code, binding)
  const results = await Promise.allSettled([
    s.complete(v.grant, 'Fixture-password!42', binding),
    makeService().complete(v.grant, 'Fixture-password!42', binding),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(changed.length, 1)
  const row = await one<{ grantHash: string | null; codeHash: string | null }>(
    'SELECT grant_hash,code_hash FROM hrms_email_recovery WHERE challenge_hash=?',
    [recoveryHash(r.challenge)],
  )
  assert.equal(row!.grantHash, null)
  assert.equal(row!.codeHash, null)
})
test('an uncertain Google outcome cannot replay the password request', async () => {
  const s = makeService(),
    r = await s.request(owner, binding),
    v = await s.verify(r.challenge, sent[0]!.code, binding)
  googleWorks = false
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', binding))
  googleWorks = true
  await assert.rejects(s.complete(v.grant, 'Fixture-password!42', binding), { status: 401 })
  assert.equal(changed.length, 1)
})

test('recovery SMS cannot be simulated or expose codes in notification logs', async () => {
  await exec(`CREATE TABLE IF NOT EXISTS hrms_notifications (
    kind VARCHAR(50), channel VARCHAR(10), recipient VARCHAR(100), recipient_name VARCHAR(100),
    staff_no INT, nss_id INT, entity_id INT, subject VARCHAR(255), message TEXT, status VARCHAR(20),
    dedupe_key VARCHAR(190) UNIQUE, provider VARCHAR(50), provider_ref VARCHAR(255), error TEXT, sent_at DATETIME
  )`)
  const keys = ['MNOTIFY_API_KEY', 'SMSONLINEGH_API_KEY', 'MESSAGING_SIMULATE', 'NODE_ENV'] as const
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  const originalLog = console.log
  const logged: unknown[][] = []
  try {
    delete process.env.MNOTIFY_API_KEY
    delete process.env.SMSONLINEGH_API_KEY
    process.env.MESSAGING_SIMULATE = 'true'
    process.env.NODE_ENV = 'development'
    console.log = (...values: unknown[]) => {
      logged.push(values)
    }
    const result = await notify({
      kind: 'email_recovery',
      key: 'fixture:sensitive',
      phone: '0244000000',
      sms: 'Recovery code 987654',
      sensitive: true,
    })
    assert.equal(result[0]?.status, 'skipped')
    const row = await one<{ message: string; error: string; providerRef: string | null }>(
      'SELECT message,error,provider_ref FROM hrms_notifications',
    )
    assert.equal(row!.message, '[sensitive recovery message]')
    assert.equal(row!.providerRef, null)
    assert.ok(!JSON.stringify(row).includes('987654'))
    assert.equal(logged.length, 0)
  } finally {
    console.log = originalLog
    for (const key of keys) {
      const value = previous[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

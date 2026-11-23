// Local, isolated MySQL fixture. Never edits real staff records or sends messages.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import type { SessionUser } from '#/server/session-core'
import { contactUpdateSchema } from '#/lib/schemas'
import { applyContactCorrection, contactCorrectionDetails } from './contact-correction'
import { exec, one } from './db'

const database = `hrms_correction_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const actor: SessionUser = {
  id: 1,
  fullName: 'HR Reviewer',
  email: 'hr@example.com',
  role: 'hr_officer',
  staffNo: 999,
  avatarUrl: null,
  hasPassword: true,
}
const verified = { verified: true, response: 'Verified staff identity and supporting evidence with HR.' }
before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec(
    'CREATE TABLE staff (staff_no INT PRIMARY KEY,phone VARCHAR(20),email VARCHAR(150),ucc_mail VARCHAR(150),updated_at DATETIME) ENGINE=InnoDB',
  )
  await exec(`CREATE TABLE staff_request (
    id INT PRIMARY KEY,staff_no INT,category VARCHAR(40),data_field VARCHAR(120),current_value VARCHAR(600),
    correct_value VARCHAR(600),attachment VARCHAR(500),status VARCHAR(30),title VARCHAR(200),response TEXT,
    responded_by INT,responded_at DATETIME,updated_at DATETIME
  ) ENGINE=InnoDB`)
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
  await exec('DELETE FROM hrms_audit_logs')
  await exec('DELETE FROM staff_request')
  await exec('DELETE FROM staff')
  await exec(
    "INSERT INTO staff (staff_no,phone,email,ucc_mail) VALUES (12345,'0244000000','old@example.com','fixture@ucc.edu.gh')",
  )
  await exec(`INSERT INTO staff_request (id,staff_no,category,data_field,current_value,correct_value,attachment,status,title)
    VALUES (1,12345,'DATA_CORRECTION','Phone number','0244000000','0244111111','/uploads/fixture.pdf','OPEN','Correct phone')`)
})
test('staff self-service schema rejects phone and personal email even in crafted requests', () => {
  const allowed = {
    address: 'New address',
    paddress: '',
    emergencyName: '',
    emergencyRelation: '',
    emergencyPhone: '',
    emergencyAddress: '',
    ghanaCardNo: '',
    nhisNumber: '',
    nhisExpireDate: '',
  }
  assert.equal(contactUpdateSchema.safeParse(allowed).success, true)
  for (const extra of [{ phone: '0244222222' }, { email: 'hijack@example.com' }, { uccMail: 'other@ucc.edu.gh' }])
    assert.equal(contactUpdateSchema.safeParse({ ...allowed, ...extra }).success, false)
})
test('request preparation captures the HR value and does not change the staff record', async () => {
  const details = await contactCorrectionDetails(12345, 'Personal email address', '  NEW@EXAMPLE.COM  ')
  assert.deepEqual(details, { currentValue: 'old@example.com', correctValue: 'new@example.com' })
  assert.equal((await one<{ email: string }>('SELECT email FROM staff'))!.email, 'old@example.com')
  await assert.rejects(contactCorrectionDetails(12345, 'Phone number', 'not a phone'), { status: 422 })
  await assert.rejects(contactCorrectionDetails(12345, 'Personal email address', 'not an email'), { status: 422 })
  await assert.rejects(contactCorrectionDetails(12345, 'Phone number', '0244000000'), { status: 422 })
})
test('only a permitted reviewer with explicit verification and notes can apply', async () => {
  await assert.rejects(applyContactCorrection(1, { ...actor, role: 'viewer' }, verified), { status: 403 })
  for (const input of [
    { response: verified.response },
    { ...verified, verified: false },
    { ...verified, response: 'OK' },
    { ...verified, phone: '0244999999' },
  ])
    await assert.rejects(applyContactCorrection(1, actor, input), { status: 422 })
  assert.equal((await one<{ phone: string }>('SELECT phone FROM staff'))!.phone, '0244000000')
})
test('verification applies only the requested contact, resolves the request and writes the reviewer audit atomically', async () => {
  await applyContactCorrection(1, actor, verified)
  assert.deepEqual(await one('SELECT phone,email,ucc_mail FROM staff'), {
    phone: '0244111111',
    email: 'old@example.com',
    uccMail: 'fixture@ucc.edu.gh',
  })
  const request = await one<{ status: string; response: string; respondedBy: number }>(
    'SELECT status,response,responded_by FROM staff_request',
  )
  assert.deepEqual(request, { status: 'RESOLVED', response: verified.response, respondedBy: actor.id })
  const log = await one<{ userId: number; entityId: number; summary: string }>(
    'SELECT user_id,entity_id,summary FROM hrms_audit_logs',
  )
  assert.equal(log!.userId, actor.id)
  assert.equal(log!.entityId, 12345)
  assert.match(log!.summary, /request #1/)
  await assert.rejects(applyContactCorrection(1, actor, verified), { status: 409 })
})
test('personal email correction never changes the institutional email', async () => {
  await exec(
    "UPDATE staff_request SET data_field='Personal email address',current_value='old@example.com',correct_value='NEW@EXAMPLE.COM'",
  )
  await applyContactCorrection(1, actor, verified)
  assert.deepEqual(await one('SELECT email,ucc_mail FROM staff'), {
    email: 'new@example.com',
    uccMail: 'fixture@ucc.edu.gh',
  })
})
test('changed HR records, closed requests, missing evidence and unsupported fields cannot be applied', async () => {
  await exec("UPDATE staff SET phone='0244333333'")
  await assert.rejects(applyContactCorrection(1, actor, verified), { status: 409 })
  await exec("UPDATE staff SET phone='0244000000'")
  await exec("UPDATE staff_request SET status='CLOSED'")
  await assert.rejects(applyContactCorrection(1, actor, verified), { status: 409 })
  await exec("UPDATE staff_request SET status='OPEN',attachment=NULL")
  await assert.rejects(applyContactCorrection(1, actor, verified), { status: 422 })
  await exec("UPDATE staff_request SET attachment='/uploads/fixture.pdf',data_field='ucc_mail'")
  await assert.rejects(applyContactCorrection(1, actor, verified), { status: 422 })
  assert.equal((await one<{ phone: string }>('SELECT phone FROM staff'))!.phone, '0244000000')
  assert.equal((await one<{ n: number }>('SELECT COUNT(*) n FROM hrms_audit_logs'))!.n, 0)
})
test('simultaneous approvals apply once and preserve one audit entry', async () => {
  const results = await Promise.allSettled([
    applyContactCorrection(1, actor, verified),
    applyContactCorrection(1, actor, verified),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await one<{ n: number }>('SELECT COUNT(*) n FROM hrms_audit_logs'))!.n, 1)
})

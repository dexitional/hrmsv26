import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { circularContentSchema } from '#/lib/schemas'
import { exec, one } from './db'
import { editCircularContent } from './circular-edit'

const database = `hrms_circular_edit_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const input = {
  subject: 'Updated notice',
  letterNo: 'DHR/2',
  message: 'Corrected information',
  smsNote: 'Updated summary',
  attachment: '/api/files/new.pdf',
  attachmentName: 'New.pdf',
}
const link = () => '/signed/new.pdf'
before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec(
    `CREATE TABLE circular (id INT PRIMARY KEY,stage VARCHAR(20),subject VARCHAR(300),letter_no VARCHAR(100),message TEXT,sms_note TEXT,attachment VARCHAR(500),attachment_name VARCHAR(255),updated_at DATETIME,recipient_count INT,published_at DATETIME,send_sms TINYINT) ENGINE=InnoDB`,
  )
  await exec(
    `CREATE TABLE notification (id INT PRIMARY KEY,staff_no INT,action VARCHAR(255),title VARCHAR(600),message TEXT,attachment VARCHAR(500),read_flag CHAR(1),datetime DATETIME) ENGINE=InnoDB`,
  )
  await exec('CREATE TABLE hrms_circular_recipients (circular_id INT,staff_no INT,notification_id INT) ENGINE=InnoDB')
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
  for (const table of ['circular', 'notification', 'hrms_circular_recipients', 'hrms_audit_logs'])
    await exec(`DELETE FROM ${table}`)
  await exec(
    "INSERT INTO circular (id,stage,subject,recipient_count,published_at,send_sms) VALUES (1,'PUBLISHED','Original notice',1,'2026-11-20 12:00:00',1)",
  )
  await exec(
    "INSERT INTO notification (id,staff_no,title,read_flag,datetime) VALUES (10,12345,'Original notice','1','2026-11-20 12:00:00'),(11,54321,'Unrelated','0','2026-11-20 12:00:00')",
  )
  await exec('INSERT INTO hrms_circular_recipients VALUES (1,12345,10)')
})
test('published content edits refresh only existing copies and preserve delivery/read history', async () => {
  await editCircularContent(1, input, 42, link)
  const c = await one('SELECT * FROM circular WHERE id=1')
  assert.equal(c!.subject, input.subject)
  assert.equal(c!.stage, 'PUBLISHED')
  assert.equal(c!.recipientCount, 1)
  assert.equal(c!.sendSms, 1)
  assert.equal(c!.publishedAt, '2026-11-20 12:00:00')
  const n = await one('SELECT * FROM notification WHERE id=10')
  assert.equal(n!.title, input.subject)
  assert.equal(n!.message, input.message)
  assert.equal(n!.attachment, '/signed/new.pdf')
  assert.equal(n!.readFlag, '1')
  assert.equal(n!.datetime, '2026-11-20 12:00:00')
  assert.equal((await one('SELECT title FROM notification WHERE id=11'))!.title, 'Unrelated')
  assert.equal((await one('SELECT COUNT(*) n FROM notification'))!.n, 2)
  assert.equal((await one('SELECT user_id FROM hrms_audit_logs'))!.userId, 42)
})
test('archived circulars remain archived and attachments can be removed', async () => {
  await exec("UPDATE circular SET stage='ARCHIVED'")
  await editCircularContent(1, { ...input, attachment: null }, 42, () => null)
  const c = await one('SELECT stage,attachment,attachment_name FROM circular')
  assert.deepEqual(c, { stage: 'ARCHIVED', attachment: null, attachmentName: null })
  assert.equal((await one('SELECT attachment FROM notification WHERE id=10'))!.attachment, null)
})
test('content requests cannot change audience, publication status or delivery channels', () => {
  for (const extra of [{ stage: 'DRAFT' }, { staffNos: [54321] }, { sendSms: false }, { publishedAt: '2026-11-23' }])
    assert.equal(circularContentSchema.safeParse({ ...input, ...extra }).success, false)
  assert.equal(circularContentSchema.safeParse({ ...input, message: '', attachment: '' }).success, false)
  assert.equal(circularContentSchema.safeParse({ ...input, subject: '' }).success, false)
})
test('drafts, missing circulars and active sends cannot use the content editor', async () => {
  await assert.rejects(editCircularContent(999, input, 42, link), { status: 404 })
  await assert.rejects(
    editCircularContent(1, input, 42, link, () => true),
    { status: 409 },
  )
  await exec("UPDATE circular SET stage='DRAFT'")
  await assert.rejects(editCircularContent(1, input, 42, link), { status: 409 })
  assert.equal((await one('SELECT subject FROM circular'))!.subject, 'Original notice')
})
test('failed copy updates roll back the circular edit', async () => {
  await assert.rejects(
    editCircularContent(1, input, 42, () => {
      throw new Error('Link generation failed')
    }),
  )
  assert.equal((await one('SELECT subject FROM circular'))!.subject, 'Original notice')
  assert.equal((await one('SELECT COUNT(*) n FROM hrms_audit_logs'))!.n, 0)
})

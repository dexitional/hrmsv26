// Isolated local MySQL fixtures; never change live staff records.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import type { SessionUser } from '#/server/session-core'
import { STAFF_EXIT_TYPES } from '#/lib/staff-exit'
import { saveStaffExit } from './staff-exit'
import { STAFF_TAB_SQL } from './staff-tabs'
import { exec, one, scalar } from './db'

const database = `hrms_exit_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const actor: SessionUser = {
  id: 1,
  fullName: 'HR Officer',
  email: 'hr@example.com',
  role: 'hr_officer',
  staffNo: 999,
  avatarUrl: null,
  hasPassword: true,
}
const input = { staffNo: 13832, exitDate: '2026-11-23', exitRemark: 'Approved retirement', staffStatus: 'RETIRED' }

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec(`CREATE TABLE staff (
    staff_no INT PRIMARY KEY, staff_status VARCHAR(50), exit_date DATE, exit_remark TEXT,
    flag_delete INT DEFAULT 0, updated_at DATETIME, phone VARCHAR(20), ucc_mail VARCHAR(150)
  ) ENGINE=InnoDB`)
  await exec(readFileSync('../../packages/db/migrations/0002_create_hrms_audit_logs.sql', 'utf8'))
  await exec(readFileSync('../../packages/db/migrations/0052_audit_login_metadata.sql', 'utf8'))
  await exec('CREATE TABLE postretire (staff_no INT, active VARCHAR(1), start_post DATE, end_post DATE) ENGINE=InnoDB')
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
  await exec('DELETE FROM staff')
  await exec('DELETE FROM postretire')
  await exec(`INSERT INTO staff (staff_no,staff_status,phone,ucc_mail) VALUES
    (13832,'PERMANENT','0244000000','fixture@ucc.edu.gh'),(13833,'TEMPORAL',NULL,NULL)`)
})

test('updates only the selected staff exit fields and records the acting admin and status transition', async () => {
  await saveStaffExit(13832, actor, input)
  assert.deepEqual(
    await one('SELECT staff_status,exit_date,exit_remark,phone,ucc_mail FROM staff WHERE staff_no=13832'),
    {
      staffStatus: 'RETIRED',
      exitDate: input.exitDate,
      exitRemark: input.exitRemark,
      phone: '0244000000',
      uccMail: 'fixture@ucc.edu.gh',
    },
  )
  assert.equal(await scalar('SELECT staff_status FROM staff WHERE staff_no=13833'), 'TEMPORAL')
  const log = await one('SELECT * FROM hrms_audit_logs')
  assert.equal(log?.userId, actor.id)
  assert.equal(log?.entity, 'staff')
  assert.equal(log?.entityId, 13832)
  assert.equal(log?.action, 'end_service')
  assert.equal(log?.staffNo, 13832)
  assert.equal(log?.details.before.staffStatus, 'PERMANENT')
  assert.equal(log?.details.after.exitRemark, input.exitRemark)
  assert.match(log?.summary, /PERMANENT → RETIRED/)
  assert.match(log?.summary, /2026-11-23/)
  assert.match(log?.summary, /Approved retirement/)
})

test('all nine supplied exit types are supported and the current details can be corrected', async () => {
  for (const type of STAFF_EXIT_TYPES) {
    await saveStaffExit(13832, actor, { ...input, staffStatus: type.value })
    assert.equal(await scalar('SELECT staff_status FROM staff WHERE staff_no=13832'), type.value)
  }
  await saveStaffExit(13832, actor, { ...input, exitDate: '2027-02-28', exitRemark: ' Revised date ' })
  assert.deepEqual(await one('SELECT exit_date,exit_remark,staff_status FROM staff WHERE staff_no=13832'), {
    exitDate: '2027-02-28',
    exitRemark: 'Revised date',
    staffStatus: 'RETIRED',
  })
})

test('denies read-only users, invalid targets, mismatched staff numbers and deleted records', async () => {
  await assert.rejects(saveStaffExit(13832, { ...actor, role: 'viewer' }, input), { status: 403 })
  for (const target of [0, -1, 1.5, NaN]) await assert.rejects(saveStaffExit(target, actor, input), { status: 422 })
  await assert.rejects(saveStaffExit(13833, actor, input), { status: 422 })
  await assert.rejects(saveStaffExit(99999, actor, { ...input, staffNo: 99999 }), { status: 404 })
  await exec('UPDATE staff SET flag_delete=1 WHERE staff_no=13832')
  await assert.rejects(saveStaffExit(13832, actor, input), { status: 404 })
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 0)
})

test('rejects impossible or missing dates, blank reasons, unknown types and extra fields without writes', async () => {
  for (const patch of [
    { exitDate: '' },
    { exitDate: '2026-02-30' },
    { exitDate: '0000-01-01' },
    { exitDate: '23/11/2026' },
    { exitRemark: '  ' },
    { exitRemark: 'x'.repeat(2001) },
    { staffStatus: 'INVALID' },
    { staffStatus: '' },
    { phone: '0244999999' },
  ])
    await assert.rejects(saveStaffExit(13832, actor, { ...input, ...patch }), { status: 422 })
  assert.equal(await scalar('SELECT staff_status FROM staff WHERE staff_no=13832'), 'PERMANENT')
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 0)
})

test('concurrent duplicate submissions create just one audit entry', async () => {
  await Promise.all([saveStaffExit(13832, actor, input), saveStaffExit(13832, actor, input)])
  assert.equal(await scalar('SELECT COUNT(*) FROM hrms_audit_logs'), 1)
})

test('an audit failure rolls back the status and exit details', async () => {
  await exec(`CREATE TRIGGER fail_exit_audit BEFORE INSERT ON hrms_audit_logs
    FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Fixture audit failure'`)
  try {
    await assert.rejects(saveStaffExit(13832, actor, input), /Fixture audit failure/)
    assert.deepEqual(await one('SELECT staff_status,exit_date,exit_remark FROM staff WHERE staff_no=13832'), {
      staffStatus: 'PERMANENT',
      exitDate: null,
      exitRemark: null,
    })
  } finally {
    await exec('DROP TRIGGER fail_exit_audit')
  }
})

test('exit statuses move staff out of Contract even when an old contract remains active', async () => {
  await exec("INSERT INTO postretire VALUES (13832,'1','2020-01-01','9999-12-31')")
  const inTab = (tab: string) => scalar(`SELECT COUNT(*) FROM staff s WHERE s.staff_no=13832 AND ${STAFF_TAB_SQL[tab]}`)
  assert.equal(await inTab('contract'), 1)
  for (const staffStatus of ['RETIRED', 'RESIGNED', 'DISMISSED', 'DEAD', 'ABSENCE']) {
    await saveStaffExit(13832, actor, { ...input, staffStatus })
    assert.equal(await inTab('inactive'), 1)
    assert.equal(await inTab('contract'), 0)
    assert.equal(await inTab('active'), 0)
  }
  await saveStaffExit(13832, actor, { ...input, staffStatus: 'SECONDMENT' })
  assert.equal(await inTab('active'), 1)
  await saveStaffExit(13832, actor, { ...input, staffStatus: 'CONTRACT' })
  assert.equal(await inTab('contract'), 1)
  // A genuine post-retirement contract can follow the retirement date.
  await saveStaffExit(13832, actor, { ...input, exitDate: '2019-12-31' })
  assert.equal(await inTab('contract'), 1)
  assert.equal(await scalar('SELECT active FROM postretire'), '1')
  await exec('UPDATE staff SET staff_status=NULL WHERE staff_no=13832')
  assert.equal(await inTab('inactive'), 1)
})

test('exit audit preserves full before/after reasons and the reported IP when correcting details', async () => {
  const original = 'A'.repeat(1900)
  await saveStaffExit(13832, actor, { ...input, exitRemark: original }, '192.0.2.1')
  await saveStaffExit(13832, actor, { ...input, exitRemark: 'Corrected reason' }, '192.0.2.2')
  const log = await one('SELECT * FROM hrms_audit_logs ORDER BY id DESC LIMIT 1')
  assert.equal(log?.details.before.exitRemark, original)
  assert.equal(log?.details.after.exitRemark, 'Corrected reason')
  assert.equal(log?.ip, '192.0.2.2')
  assert.equal(log?.action, 'end_service')
})

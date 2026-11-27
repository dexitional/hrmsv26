// The leave lock (staff.flag_leave_lock). Isolated local MySQL fixture: the
// staff and leave_dump tables cloned empty from the local hr26 layout. Nothing
// here sends notifications or runs the scheduled jobs.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { exec, scalar } from './db'
import { releaseLeaveFlags, releaseLeaveLocks, syncLeaveLocks } from './leave-lock'

const database = `hrms_leave_lock_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined

const APPLICANT = 801
const RELIEVER = 802
const OTHER = 803

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  const source = uri.pathname.slice(1)
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  for (const t of ['staff', 'leave_dump']) await admin.query(`CREATE TABLE \`${database}\`.\`${t}\` LIKE \`${source}\`.\`${t}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  await exec('DELETE FROM leave_dump')
  await exec('DELETE FROM staff')
  for (const no of [APPLICANT, RELIEVER, OTHER]) await exec("INSERT INTO staff (staff_no, fname, lname, flag_leave, flag_leave_lock) VALUES (?, 'Fixture', ?, 0, 0)", [no, String(no)])
})

const lock = async (staffNo: number) => Number(await scalar('SELECT flag_leave_lock FROM staff WHERE staff_no = ?', [staffNo]))
const apply = (status: string, applied: string, relievedBy: number | null = null) =>
  exec("INSERT INTO leave_dump (staff_no, type_id, approved_days, status, applied_date, start_date, end_date, relieved_by) VALUES (?, 2, 10, ?, ?, ?, ?, ?)", [
    APPLICANT,
    status,
    applied,
    applied,
    applied,
    relievedBy,
  ]).then((r) => r.insertId)
const setStatus = (id: number, status: string) => exec('UPDATE leave_dump SET status = ? WHERE id = ?', [status, id])

test('applying switches the lock on; the leave ending switches it off', async () => {
  const id = await apply('HEAD-PENDING', '2026-03-02')
  await syncLeaveLocks([APPLICANT], undefined, '2026-03-02')
  assert.equal(await lock(APPLICANT), 1)

  // Recommended by the head with a reliever: both locked.
  await exec("UPDATE leave_dump SET status = 'HR-PENDING', relieved_by = ? WHERE id = ?", [RELIEVER, id])
  await syncLeaveLocks([APPLICANT, RELIEVER], undefined, '2026-03-05')
  assert.deepEqual([await lock(APPLICANT), await lock(RELIEVER)], [1, 1])

  await setStatus(id, 'GRANTED')
  assert.equal(await releaseLeaveLocks('2026-04-01'), 0, 'granted leave still holds both locks')

  await setStatus(id, 'ENDED')
  assert.equal(await releaseLeaveLocks('2026-04-20'), 2)
  assert.deepEqual([await lock(APPLICANT), await lock(RELIEVER)], [0, 0])
})

test('withdrawn, not recommended, rejected or cancelled: the lock comes off', async () => {
  for (const end of ['CANCELLED', 'HEAD-REJECTED', 'HR-REJECTED']) {
    await exec('DELETE FROM leave_dump')
    const id = await apply('HEAD-PENDING', '2026-05-04')
    await syncLeaveLocks([APPLICANT], undefined, '2026-05-04')
    assert.equal(await lock(APPLICANT), 1)
    await setStatus(id, end)
    await syncLeaveLocks([APPLICANT], undefined, '2026-05-06')
    assert.equal(await lock(APPLICANT), 0, end)
  }
})

test('31 December: an application still pending at the head no longer holds the lock', async () => {
  await apply('HEAD-PENDING', '2026-06-10')
  await syncLeaveLocks([APPLICANT], undefined, '2026-06-10')
  assert.equal(await lock(APPLICANT), 1)
  assert.equal(await releaseLeaveLocks('2026-12-30'), 0, 'still the same year')
  assert.equal(await lock(APPLICANT), 1)
  assert.equal(await releaseLeaveLocks('2026-12-31'), 1)
  assert.equal(await lock(APPLICANT), 0)
})

test('a head-pending application from an earlier year is released on any day', async () => {
  await apply('HEAD-PENDING', '2025-08-01')
  await exec('UPDATE staff SET flag_leave_lock = 1 WHERE staff_no = ?', [APPLICANT])
  assert.equal(await releaseLeaveLocks('2026-02-01'), 1)
  assert.equal(await lock(APPLICANT), 0)
})

test('the year end does not release leave already with HR or granted', async () => {
  await apply('HR-PENDING', '2026-11-20', RELIEVER)
  await exec('UPDATE staff SET flag_leave_lock = 1 WHERE staff_no IN (?, ?)', [APPLICANT, RELIEVER])
  assert.equal(await releaseLeaveLocks('2026-12-31'), 0)
  assert.deepEqual([await lock(APPLICANT), await lock(RELIEVER)], [1, 1])
})

test('the sweep only switches locks off, and clears stale ones', async () => {
  await apply('HR-PENDING', '2026-07-01')
  // OTHER holds a lock with nothing behind it (left over from the old portal).
  await exec('UPDATE staff SET flag_leave_lock = 1 WHERE staff_no = ?', [OTHER])
  assert.equal(await releaseLeaveLocks('2026-07-02'), 1)
  assert.deepEqual([await lock(APPLICANT), await lock(OTHER)], [0, 0], 'the applicant was not switched on by the sweep')
})

test('dates are checked before they reach SQL', async () => {
  await assert.rejects(releaseLeaveLocks("2026-01-01'); DROP TABLE staff; --"), /Not a date/)
})

const flag = async (staffNo: number) => Number(await scalar('SELECT flag_leave FROM staff WHERE staff_no = ?', [staffNo]))

test('leave status: on leave and relieving come off once the leave has ended', async () => {
  const id = await apply('GRANTED', '2026-03-02', RELIEVER)
  await exec('UPDATE staff SET flag_leave = 1 WHERE staff_no = ?', [APPLICANT])
  await exec('UPDATE staff SET flag_leave = 2 WHERE staff_no = ?', [RELIEVER])
  assert.deepEqual(await releaseLeaveFlags(), { onLeave: 0, relieving: 0 }, 'granted leave holds both')
  await setStatus(id, 'ENDED')
  assert.deepEqual(await releaseLeaveFlags(), { onLeave: 1, relieving: 1 })
  assert.deepEqual([await flag(APPLICANT), await flag(RELIEVER)], [0, 0])
})

test('leave status: stale flags are cleared and the sweep never switches one on', async () => {
  await apply('GRANTED', '2026-03-02')
  // OTHER is marked on leave and relieving nobody's current leave.
  await exec('UPDATE staff SET flag_leave = 1 WHERE staff_no = ?', [OTHER])
  await exec('UPDATE staff SET flag_leave = 2 WHERE staff_no = ?', [RELIEVER])
  assert.deepEqual(await releaseLeaveFlags(), { onLeave: 1, relieving: 1 })
  assert.deepEqual([await flag(APPLICANT), await flag(OTHER), await flag(RELIEVER)], [0, 0, 0])
})

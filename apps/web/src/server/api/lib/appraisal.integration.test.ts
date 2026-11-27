// Local, isolated MySQL fixture (tables cloned empty from the local hr26 layout).
// Completing the supervisor's Form B countersigns and locks the self-appraisal (Form A).
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { formASchema } from '#/lib/schemas'
import { SUPERVISOR_SIGNED, loadFormA, loadFormB, recordAppraisalStep, saveFormA } from './appraisal'
import { exec, one } from './db'

const database = `hrms_appraisal_test_${randomBytes(6).toString('hex')}`
const TABLES = ['staff_appraisal', 'staff_self_appraisal', 'appraisal_question', 'appraisal_cat', 'staff', 'promotion', 'job']
const STAFF = 12345
const supervisor = { staffNo: 777, name: 'Head Of Unit', rank: 'Senior Lecturer' }
// The fixture staff member is junior staff: their Form B has 7 competencies,
// "Mentoring Others" only where applicable.
const JS_COMPETENCIES = [1, 3, 4, 6, 7, 9, 11]
const formB = formASchema.parse({
  purpose: 'Annual Appraisal',
  ratings: JS_COMPETENCIES.map((competency) => ({ competency, rating: competency === 11 ? 'NA' : 'A', example: competency === 1 ? 'Rebuilt the filing system.' : '' })),
  overallSummary: 'A strong year.',
  supRating: 'Successful',
  confirm: true,
})
let admin: Connection | undefined

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  const source = uri.pathname.slice(1)
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  for (const t of TABLES) await admin.query(`CREATE TABLE \`${database}\`.\`${t}\` LIKE \`${source}\`.\`${t}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec("INSERT INTO appraisal_cat (cat_id, cat_name) VALUES (1, 'Fixture category')")
  await exec("INSERT INTO appraisal_question (question_id, cat_id, question) VALUES (1, 1, 'Fixture question')")
  await exec("INSERT INTO staff (staff_no, title, fname, lname) VALUES (777, 'Dr.', 'Head', 'Of Unit')")
  await exec("INSERT INTO staff (staff_no, title, fname, lname, staff_group) VALUES (?, 'Mr.', 'Fixture', 'Clerk', 'JS')", [STAFF])
  await exec("INSERT INTO job (id, title, type, active) VALUES (1, 'LECTURER', 'ACADEMIC', '1')")
  await exec("INSERT INTO staff (staff_no, title, fname, lname, staff_group, job_id) VALUES (54321, 'Dr.', 'Fixture', 'Lecturer', 'SM', 1)")
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  await exec('DELETE FROM staff_appraisal')
  await exec('DELETE FROM staff_self_appraisal')
})

const submitSelf = () =>
  exec(
    "INSERT INTO staff_self_appraisal (staff_no, supervisor_name, yr_onreview, accomplishments, emp_signed, emp_signed_at, app_status) VALUES (?, 'Head Of Unit', '2026', 'Delivered.', 'Employee Signed', NOW(), 1)",
    [STAFF],
  )
// The staff member's edit, exactly as PUT /api/portal/appraisal/b/:id guards it.
const editSelf = (text: string) =>
  exec("UPDATE staff_self_appraisal SET accomplishments = ? WHERE staff_no = ? AND yr_onreview = '2026' AND app_status = 1", [text, STAFF])

test('Form B cannot be completed before the self-appraisal (Form A) is in', async () => {
  await assert.rejects(saveFormA(STAFF, '2026', formB, supervisor), (e: any) => e.status === 409 && /self-appraisal \(Form A\)/.test(e.message))
  assert.equal((await one<{ n: number }>('SELECT COUNT(*) AS n FROM staff_appraisal'))!.n, 0)
})

test('the self-appraisal stays editable until Form B is completed, then locks', async () => {
  await submitSelf()
  assert.equal((await editSelf('Delivered more.')).affectedRows, 1)

  const result = await saveFormA(STAFF, '2026', formB, supervisor)
  assert.deepEqual(result, { count: 7, countersigned: true, formCode: 'JS' })
  const self = await loadFormB({ staffNo: STAFF, year: '2026' })
  assert.equal(Number(self!.appStatus), 2)
  assert.equal(self!.supSigned, SUPERVISOR_SIGNED)
  assert.equal(Number(self!.supervisorStaffNo), supervisor.staffNo)
  assert.ok(self!.supSignedAt)
  assert.equal(self!.accomplishments, 'Delivered more.')
  assert.equal(self!.countersignedBy, 'Dr. Head Of Unit')

  assert.equal((await editSelf('Too late.')).affectedRows, 0)
})

test('editing Form B again keeps the original countersignature', async () => {
  await submitSelf()
  await saveFormA(STAFF, '2026', formB, supervisor)
  await exec("UPDATE staff_self_appraisal SET sup_signed_at = '2026-01-02 03:04:05'")
  const again = await saveFormA(STAFF, '2026', { ...formB, overallSummary: 'Revised.' }, supervisor)
  assert.deepEqual(again, { count: 7, countersigned: false, formCode: 'JS' })
  const row = await one<{ at: string }>("SELECT DATE_FORMAT(sup_signed_at, '%Y-%m-%d %H:%i:%s') AS at FROM staff_self_appraisal")
  assert.equal(row!.at, '2026-01-02 03:04:05')
  assert.equal((await one<{ s: string }>('SELECT MAX(overall_summary) AS s FROM staff_appraisal'))!.s, 'Revised.')
})

test('Form B follows the official form for the category: one rating per competency', async () => {
  await submitSelf()
  // Every competency needs a rating; "not applicable" only where the form allows it.
  await assert.rejects(saveFormA(STAFF, '2026', { ...formB, ratings: formB.ratings.slice(1) }, supervisor), /Not yet rated: Job Knowledge/)
  await assert.rejects(
    saveFormA(STAFF, '2026', { ...formB, ratings: formB.ratings.map((r) => (r.competency === 3 ? { ...r, rating: 'NA' as const } : r)) }, supervisor),
    /where applicable/,
  )
  await saveFormA(STAFF, '2026', formB, supervisor)
  const f = await loadFormA(STAFF, '2026')
  assert.equal(f!.formCode, 'JS')
  assert.deepEqual(f!.competencies!.map((c) => c.id), JS_COMPETENCIES)
  assert.equal(f!.competencies![0]!.example, 'Rebuilt the filing system.')
  assert.equal(f!.competencies!.at(-1)!.title, 'Mentoring Others (Where Applicable)')
  assert.equal(f!.competencies!.at(-1)!.rating, 'NA')
  assert.equal(f!.answers.length, 0)
})

test('a senior member in an academic post is appraised on the teaching form', async () => {
  await exec("INSERT INTO staff_self_appraisal (staff_no, supervisor_name, yr_onreview, accomplishments, emp_signed, emp_signed_at, app_status) VALUES (54321, 'Head', '2026', 'Taught.', 'Employee Signed', NOW(), 1)")
  const all = Array.from({ length: 12 }, (_, i) => ({ competency: i + 1, rating: 'X' as const, example: '' }))
  const r = await saveFormA(54321, '2026', { ...formB, ratings: all }, supervisor)
  assert.deepEqual([r.formCode, r.count], ['SM_TEACHING', 12])
  const f = await loadFormA(54321, '2026')
  assert.match(f!.competencies![0]!.bullets.join(' '), /new technology in teaching/)
})

test('the process: meeting scheduled and held, kept when Form B changes; expectations once signed', async () => {
  await submitSelf()
  await assert.rejects(recordAppraisalStep(STAFF, '2026', { step: 'held', on: '2026-03-01' }), /Complete the appraisal/)
  await saveFormA(STAFF, '2026', formB, supervisor)
  await recordAppraisalStep(STAFF, '2026', { step: 'schedule', at: '2026-03-05T10:30', venue: 'Head’s office' })
  await recordAppraisalStep(STAFF, '2026', { step: 'held', on: '2026-03-05' })
  await assert.rejects(recordAppraisalStep(STAFF, '2026', { step: 'held', on: '2999-01-01' }), /future/)
  await saveFormA(STAFF, '2026', { ...formB, overallSummary: 'Revised after the meeting.' }, supervisor)
  let f = await loadFormA(STAFF, '2026')
  assert.deepEqual([String(f!.meetingAt).slice(0, 16), f!.meetingVenue, f!.meetingHeldOn], ['2026-03-05 10:30', 'Head’s office', '2026-03-05'])
  await assert.rejects(recordAppraisalStep(STAFF, '2026', { step: 'expectations', at: '2026-04-01T09:00', venue: null }), /once the staff member has signed/)
  await exec("UPDATE staff_appraisal SET app_status = 2, emp_signed = 'Employee Signed', emp_signed_at = NOW() WHERE staff_no = ?", [STAFF])
  await recordAppraisalStep(STAFF, '2026', { step: 'expectations', at: '2026-04-01T09:00', venue: null })
  f = await loadFormA(STAFF, '2026')
  assert.equal(String(f!.expectationsAt).slice(0, 16), '2026-04-01 09:00')
})

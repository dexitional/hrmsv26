// Accommodation applications. Isolated local MySQL fixture: the HR tables
// cloned empty from the local hr26 layout, plus the new applications table.
// Nothing here sends notifications.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { accommodationApplySchema } from '#/lib/accommodation'
import { applicantContext, loadApplication, saveApplication } from './accommodation'
import { exec } from './db'

const database = `hrms_accommodation_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const SM = 701
const SM_SPOUSE = 702
const SS = 703
const JS = 704

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  const source = uri.pathname.slice(1)
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  for (const t of ['staff', 'promotion', 'unit', 'job', 'scale', 'staff_rel', 'position', 'hrms_users', 'hrms_accommodation_applications'])
    await admin.query(`CREATE TABLE \`${database}\`.\`${t}\` LIKE \`${source}\`.\`${t}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec("INSERT INTO unit (id, long_name) VALUES (1, 'DEPARTMENT OF MATHEMATICS')")
  await exec("INSERT INTO job (id, title, type, active) VALUES (1, 'SENIOR LECTURER', 'ACADEMIC', '1'), (2, 'PRINCIPAL TECHNICIAN', 'NON-ACADEMIC', '1'), (3, 'DRIVER', 'NON-ACADEMIC', '1')")
  for (const [no, grp, job, ms] of [[SM, 'SM', 1, 'MARRIED'], [SM_SPOUSE, 'SM', 1, 'MARRIED'], [SS, 'SS', 2, 'SINGLE'], [JS, 'JS', 3, 'SINGLE']] as const)
    await exec("INSERT INTO staff (staff_no, title, fname, lname, staff_group, unit_id, job_id, phone, first_appoint_date, mstatus) VALUES (?, 'Dr.', 'Fixture', ?, ?, 1, ?, '0240000000', '2016-01-15', ?)", [no, String(no), grp, job, ms])
  await exec("INSERT INTO staff_rel (staff_no, relation, fname, lname, active) VALUES (?, 'CHILD', 'A', 'B', '1'), (?, 'CHILD', 'C', 'D', '1'), (?, 'WARD', 'E', 'F', '1')", [SM, SM, SM])
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  await exec('DELETE FROM hrms_accommodation_applications')
})

const form = (over: Record<string, unknown> = {}) =>
  accommodationApplySchema.parse({ phone: '0240000000', presentType: 'NONE', children: 2, married: true, preferences: ['Bungalow 12', 'Flat 3'], signedName: 'Dr. Fixture', agree: true, ...over })

test('the form and pre-fill follow the staff group and HR record', async () => {
  const sm = await applicantContext(SM)
  assert.equal(sm.category, 'SM')
  assert.equal(sm.suggested.statusRank, 'Senior Lecturer')
  assert.equal(sm.suggested.married, true)
  assert.equal(sm.suggested.children, 2, 'senior members count children, not wards')
  assert.equal(sm.particulars.unitName, 'Department of Mathematics')
  assert.equal((await applicantContext(SS)).suggested.statusRank, 'Principal Technician and analogous grades')
  assert.equal((await applicantContext(JS)).category, null)
})

test('applying saves the particulars and the claimed points', async () => {
  const r = await saveApplication(SM, form({ statusRank: 'Senior Lecturer' }), null)
  const a = await loadApplication(r.id)
  assert.equal(a!.status, 'SUBMITTED')
  assert.equal(a!.category, 'SM')
  assert.equal(a!.fullName, 'Dr. Fixture 701')
  assert.deepEqual(a!.preferences, ['Bungalow 12', 'Flat 3'])
  assert.equal(a!.claimedPoints.status, 25)
  assert.equal(a!.claimedPoints.family, 4)
  assert.equal(a!.points, a!.claimedPoints.total)
})

test('one open application at a time; changes only while SUBMITTED', async () => {
  const r = await saveApplication(SM, form(), null)
  await assert.rejects(saveApplication(SM, form(), null), /already have an accommodation application/)
  await saveApplication(SM, form({ preferences: ['Bungalow 40'] }), r.id)
  assert.deepEqual((await loadApplication(r.id))!.preferences, ['Bungalow 40'])
  await exec("UPDATE hrms_accommodation_applications SET status = 'UNDER_REVIEW' WHERE id = ?", [r.id])
  await assert.rejects(saveApplication(SM, form(), r.id), /can no longer be changed/)
  await assert.rejects(saveApplication(SS, form(), r.id), /not found/i, 'not another staff member’s')
})

test('joint application: a spouse in the same category only', async () => {
  const r = await saveApplication(SM, form({ spouseStaffNo: SM_SPOUSE }), null)
  assert.equal((await loadApplication(r.id))!.spouseName, 'Dr. Fixture 702')
  await exec('DELETE FROM hrms_accommodation_applications')
  await assert.rejects(saveApplication(SM, form({ spouseStaffNo: SS }), null), /same staff category/)
  await assert.rejects(saveApplication(SM, form({ spouseStaffNo: SM }), null), /not your own/)
})

test('the form’s own options and limits', async () => {
  await assert.rejects(saveApplication(JS, form(), null), /no form for your category/)
  await assert.rejects(saveApplication(SS, form({ presentType: 'ON_CAMPUS', presentHouse: 'B1', occupiedSince: '2020-01-01' }), null), /options on your form/)
  await assert.rejects(saveApplication(SS, form({ preferences: Array.from({ length: 9 }, (_, i) => `F${i}`) }), null), /up to 8/)
  await assert.rejects(saveApplication(SM, form({ preferences: ['B1', 'b1'] }), null), /listed once/)
  // Senior staff: no study leave or duty on their form.
  const r = await saveApplication(SS, form({ studyFrom: '2018-01-01', studyTo: '2019-01-01', dutyPost: 'HOD', dutySince: '2019-01-01' }), null)
  const a = await loadApplication(r.id)
  assert.deepEqual([a!.studyFrom, a!.dutyPost, a!.claimedPoints.duty], [null, null, 0])
})

test('the allocated apartment comes back with the application, only while allocated', async () => {
  const r = await saveApplication(SM, form(), null)
  await exec(
    `UPDATE hrms_accommodation_applications SET status = 'ALLOCATED', allocated_house = '14', allocated_type = 'BUNGALOW', allocated_block = 'Block B',
            allocated_location = 'Science Village', allocated_bedrooms = 3, allocated_on = '2026-12-01', occupy_by = '2027-01-15', allocated_rent = 250.50,
            allocation_notes = 'Collect keys from Estate Office' WHERE id = ?`,
    [r.id],
  )
  const a = await loadApplication(r.id)
  assert.deepEqual(a!.allocation, {
    type: 'BUNGALOW',
    house: '14',
    block: 'Block B',
    location: 'Science Village',
    bedrooms: 3,
    allocatedOn: '2026-12-01',
    occupyBy: '2027-01-15',
    rent: 250.5,
    notes: 'Collect keys from Estate Office',
  })
  await exec("UPDATE hrms_accommodation_applications SET status = 'UNDER_REVIEW' WHERE id = ?", [r.id])
  assert.equal((await loadApplication(r.id))!.allocation, null)
})

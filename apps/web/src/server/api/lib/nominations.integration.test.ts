// Staff Reward and Recognition nominations. Isolated local MySQL fixture (HR
// tables cloned empty from the local hr26 layout). Nothing here sends notifications.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { nominationDecisionSchema, nominationSchema } from '#/lib/nominations'
import { exec, insert } from './db'
import { loadNomination, saveNomination, searchStaff } from './nominations'

const database = `hrms_nomination_test_${randomBytes(6).toString('hex')}`
let admin: Connection | undefined
const NOMINATOR = 601
const NOMINEE = 602
const JUNIOR = 603
const RETIRED = 604
let AREA_ALL = 0
let AREA_JS = 0

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  const source = uri.pathname.slice(1)
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  for (const t of ['staff', 'promotion', 'unit', 'job', 'scale', 'hrms_users', 'hrms_award_areas', 'hrms_award_nominations'])
    await admin.query(`CREATE TABLE \`${database}\`.\`${t}\` LIKE \`${source}\`.\`${t}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec("INSERT INTO unit (id, long_name) VALUES (1, 'DIRECTORATE OF FIXTURES')")
  await exec("INSERT INTO job (id, title, type, active) VALUES (1, 'SENIOR ADMINISTRATIVE ASSISTANT', 'NON-ACADEMIC', '1')")
  for (const [no, grp, status] of [[NOMINATOR, 'SM', 'PERMANENT'], [NOMINEE, 'SS', 'PERMANENT'], [JUNIOR, 'JS', 'PERMANENT'], [RETIRED, 'SS', 'RETIRED']] as const)
    await exec("INSERT INTO staff (staff_no, title, fname, lname, staff_group, unit_id, job_id, phone, ucc_mail, staff_status) VALUES (?, 'Mr.', 'Fixture', ?, ?, 1, 1, '0240000000', ?, ?)", [
      no,
      String(no),
      grp,
      `f${no}@ucc.edu.gh`,
      status,
    ])
  AREA_ALL = await insert('hrms_award_areas', { title: 'Excellence in Service', criteria: 'Show sustained service.', eligible: 'ALL', active: 1 })
  AREA_JS = await insert('hrms_award_areas', { title: 'Best Junior Staff', criteria: null, eligible: 'JS', active: 1 })
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  await exec('DELETE FROM hrms_award_nominations')
})

const form = (over: Record<string, unknown> = {}) =>
  nominationSchema.parse({ nomineeStaffNo: NOMINEE, areaId: AREA_ALL, justification: '<p>Always first to help.</p>', consent: true, ...over })

test('the form: a nominee, an area, the case and the declaration', () => {
  assert.equal(nominationSchema.safeParse({ nomineeStaffNo: NOMINEE, areaId: AREA_ALL, justification: '<p>x</p>', consent: false }).success, false)
  assert.equal(nominationSchema.safeParse({ nomineeStaffNo: NOMINEE, justification: '<p>x</p>', consent: true }).success, false, 'an area is needed')
  assert.equal(nominationSchema.safeParse({ nomineeStaffNo: NOMINEE, areaOther: 'Innovation', justification: '<p>x</p>', consent: true }).success, true)
  assert.equal(nominationSchema.safeParse({ nomineeStaffNo: NOMINEE, areaId: AREA_ALL, justification: '<p><br></p>', consent: true }).success, false)
  assert.equal(nominationDecisionSchema.safeParse({ status: 'AWARDED' }).success, false, 'an award needs its title and date')
})

test('nominating copies both people’s particulars as at the nomination', async () => {
  const { id } = await saveNomination(NOMINATOR, form({ nominatorPhone: '0201111111' }), null)
  const n = await loadNomination(id)
  assert.deepEqual(
    [n!.status, n!.nomineeName, n!.nomineeRank, n!.nomineeUnit, n!.nomineeEmail, n!.nominatorPhone, n!.areaTitle, n!.areaCriteria],
    ['SUBMITTED', 'Mr. Fixture 602', 'Senior Administrative Assistant', 'Directorate of Fixtures', 'f602@ucc.edu.gh', '0201111111', 'Excellence in Service', 'Show sustained service.'],
  )
  assert.ok(n!.consentAt)
})

test('who may be nominated', async () => {
  await assert.rejects(saveNomination(NOMINATOR, form({ nomineeStaffNo: NOMINATOR }), null), /cannot nominate yourself/)
  await assert.rejects(saveNomination(NOMINATOR, form({ nomineeStaffNo: RETIRED }), null), /current member of staff/)
  await assert.rejects(saveNomination(NOMINATOR, form({ areaId: AREA_JS }), null), /is for junior staff/)
  await saveNomination(NOMINATOR, form({ nomineeStaffNo: JUNIOR, areaId: AREA_JS }), null)
  assert.deepEqual((await searchStaff('Fixture', NOMINATOR)).map((s) => s.staffNo).sort(), [NOMINEE, JUNIOR], 'current staff, not oneself')
})

test('once per nominee, area and year; changes only while SUBMITTED; a withdrawn one can be made again', async () => {
  const { id } = await saveNomination(NOMINATOR, form(), null)
  await assert.rejects(saveNomination(NOMINATOR, form(), null), /already nominated/)
  await saveNomination(NOMINATOR, form({ justification: '<p>Changed.</p>' }), id)
  assert.equal((await loadNomination(id))!.justification, '<p>Changed.</p>')
  await exec("UPDATE hrms_award_nominations SET status = 'SHORTLISTED' WHERE id = ?", [id])
  await assert.rejects(saveNomination(NOMINATOR, form(), id), /can no longer be changed/)
  await assert.rejects(saveNomination(NOMINEE, form({ nomineeStaffNo: JUNIOR }), id), /not found/i, 'not someone else’s')
  await exec("UPDATE hrms_award_nominations SET status = 'WITHDRAWN' WHERE id = ?", [id])
  const again = await saveNomination(NOMINATOR, form(), null)
  assert.notEqual(again.id, id)
})

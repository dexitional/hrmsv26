// Local, isolated MySQL fixture (tables cloned empty from the local hr26 layout,
// with a few fixture rows). No notifications: the library functions tested here
// do not send any; the API routes around them do.
//
// Senior and junior staff (SS, JS) apply on the online form; their head of
// department's recommendation sends the file straight to the Directorate of
// HR (level 4). Senior members keep the full path (head → dean → provost → HR).
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import type { Connection } from 'mysql2/promise'
import { parse } from 'dotenv'
import { closePool } from '@hrms/db'
import { promotionApplySchema } from '#/lib/schemas'
import type { PortalUser } from '#/server/portal-session-core'
import { checkApplicant, headAction, loadAssessment, loadPromotion, nextLevel, saveApplication, viaHodOnly } from './promotion'
import { exec, one } from './db'

const database = `hrms_promo_route_test_${randomBytes(6).toString('hex')}`
const TABLES = ['staff', 'promotion', 'unit', 'job', 'scale', 'certificate', 'transfer', 'staff_promotion', 'promotion_data', 'promo_papers', 'promo_activities', 'promo_apply_log', 'hrms_promotion_assessments']
let admin: Connection | undefined

// Department 20 reports to faculty 30, in college 40.
const HOD = 900
const DEAN = 901
const PROVOST = 902
const SS_APPLICANT = 910
const SM_APPLICANT = 911

const person = (staffNo: number, staffGroup: string) =>
  ({ staffNo, fullName: `Fixture ${staffNo}`, staffGroup, unitId: 20 }) as unknown as PortalUser

// The senior and junior staff form (Part I), with a certificate attached.
const application = (over: Record<string, unknown> = {}) =>
  promotionApplySchema.parse({
    type: 0,
    positionId: 1,
    kind: 'PROMOTION',
    appCv: '/api/files/fixture/cv.pdf',
    signature: '/api/files/fixture/signature.png',
    consent: true,
    details: { highestQualification: 'HND, 2005', lastDepartment: 'Fixture Library', dutiesPerformed: '<p>Records.</p>', justification: '<p>Ten years at post.</p>' },
    papers: [{ title: 'HND certificate', file: '/api/files/fixture/hnd.pdf', link: '' }],
    papersRequired: false,
    submit: true,
    ...over,
  })

const recommend = { action: 'recommend' as const, comment: 'Recommended.', document: '/api/files/fixture/endorsement.pdf' }
const assessment = { strengths: 'Diligent', weaknesses: 'None of note', jobKnowledge: 'Very good', interpersonal: 'Cordial', punctuality: 'Always on time' }

before(async () => {
  const uri = new URL(parse(readFileSync('.env')).DATABASE_URL!)
  if (!['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) throw new Error('Tests require local MySQL.')
  const source = uri.pathname.slice(1)
  admin = await mysql.createConnection(uri.href)
  await admin.query(`CREATE DATABASE \`${database}\``)
  for (const t of TABLES) await admin.query(`CREATE TABLE \`${database}\`.\`${t}\` LIKE \`${source}\`.\`${t}\``)
  uri.pathname = `/${database}`
  process.env.DATABASE_URL = uri.href
  await exec("INSERT INTO job (id, title, type, active) VALUES (1, 'FIXTURE RANK', 'NON-ACADEMIC', '1')")
  await exec(`INSERT INTO unit (id, long_name, parent_id, faculty_id, college_id, unit_head) VALUES
    (40, 'Fixture College', NULL, NULL, NULL, ${PROVOST}), (30, 'Fixture Faculty', 40, NULL, 40, ${DEAN}), (20, 'Fixture Department', 30, 30, 40, ${HOD})`)
  for (const [no, grp] of [[HOD, 'SM'], [DEAN, 'SM'], [PROVOST, 'SM'], [SS_APPLICANT, 'SS'], [SM_APPLICANT, 'SM']] as const) {
    await exec("INSERT INTO staff (staff_no, fname, lname, staff_group, unit_id, job_id) VALUES (?, 'Fixture', ?, ?, 20, 1)", [no, String(no), grp])
  }
})
after(async () => {
  await closePool()
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``)
    await admin.end()
  }
})
beforeEach(async () => {
  for (const t of ['staff_promotion', 'promotion_data', 'promo_papers', 'promo_activities', 'promo_apply_log']) await exec(`DELETE FROM ${t}`)
})

test('route helpers: senior and junior staff go from the head of department to HR', () => {
  assert.equal(viaHodOnly('SS'), true)
  assert.equal(viaHodOnly('js'), true)
  assert.equal(viaHodOnly('SM'), false)
  assert.equal(nextLevel('SS', 1), 4)
  assert.equal(nextLevel('JS', 1), 4)
  assert.equal(nextLevel('SM', 1), 2)
  assert.equal(nextLevel('SM', 3), 4)
})

test('senior staff: submitted to the head of department, then straight to the Directorate of HR', async () => {
  const me = person(SS_APPLICANT, 'SS')
  const d = application()
  checkApplicant(me, d)
  const id = await saveApplication(me, d, null)
  const file = await loadPromotion(id)
  assert.equal(Number(file!.promoStatus), 1)
  assert.equal(file!.staffRoute, true)
  assert.equal(file!.details.highestQualification, 'HND, 2005')
  assert.equal(file!.details.staffCategory, 'SS', 'Part I particulars kept as at the application')
  assert.equal(file!.details.consentName, 'Fixture 910', 'who consented, and when')
  assert.ok(file!.details.consentAt)

  // The head of department completes Parts II and III; the form goes to HR either way.
  await assert.rejects(headAction(person(HOD, 'SM'), id, recommend), /Complete your assessment/)
  const r = await headAction(person(HOD, 'SM'), id, { action: 'not_recommend', assessment, comment: null, document: null })
  assert.deepEqual([r.level, r.next, r.stage, r.staffAssessment, r.recommended], [1, 4, 1, true, false])
  const after = await one<{ promoStatus: number; stageStatus: number }>('SELECT promo_status, stage_status FROM staff_promotion WHERE promotion_id = ?', [id])
  assert.deepEqual([Number(after!.promoStatus), Number(after!.stageStatus)], [4, 1])
  // Confidential: the trail the applicant sees says only that it went to HR.
  const trail = await one<{ comments: string; stageActivity: string; stageFile: string | null }>('SELECT comments, stage_activity, stage_file FROM promo_activities WHERE promotion_id = ? ORDER BY activity_id DESC LIMIT 1', [id])
  assert.match(trail!.comments, /confidential cover/)
  assert.doesNotMatch(`${trail!.comments} ${trail!.stageActivity}`, /not recommend|Diligent/i)
  const a = await loadAssessment(id)
  assert.deepEqual([a!.recommend, a!.strengths, a!.assessorStaffNo], [false, 'Diligent', HOD])

  // The dean never holds it.
  await assert.rejects(headAction(person(DEAN, 'SM'), id, recommend), (e: any) => e.status === 403)
})

test('senior staff: Part I and a certificate are needed to submit', () => {
  const me = person(SS_APPLICANT, 'SS')
  assert.doesNotThrow(() => checkApplicant(me, application()))
  // The declaration ticked stands for the signature on their form.
  assert.doesNotThrow(() => checkApplicant(me, application({ signature: '' })))
  assert.throws(() => checkApplicant(me, application({ consent: false })), /Tick the declaration/)
  assert.throws(() => checkApplicant(me, application({ papers: [] })), /certificate/)
  assert.throws(() => checkApplicant(me, application({ details: { highestQualification: 'HND', dutiesPerformed: '<p><br></p>', justification: '<p>x</p>' } })), /duties/)
  assert.throws(() => checkApplicant(me, application({ details: { highestQualification: 'HND', dutiesPerformed: '<p>x</p>', justification: '' } })), /justification/)
  assert.doesNotThrow(() => checkApplicant(me, application({ submit: false, papers: [], details: {} })), 'a draft can be incomplete')
})

test('senior members keep the full path and must send papers', async () => {
  const me = person(SM_APPLICANT, 'SM')
  assert.throws(() => checkApplicant(me, application({ kind: 'REGULAR PROMOTION', signature: '', papers: [{ title: 'P', file: '/f.pdf', link: '' }] })), /signature/, 'senior members still sign')
  await assert.rejects(Promise.resolve().then(() => checkApplicant(me, application({ papers: [], kind: 'REGULAR PROMOTION' }))), /papers/)
  const d = application({ kind: 'REGULAR PROMOTION', papers: [{ title: 'A paper', file: '/api/files/fixture/paper.pdf', link: '' }], papersRequired: true })
  checkApplicant(me, d)
  const id = await saveApplication(me, d, null)
  assert.equal((await loadPromotion(id))!.staffRoute, false)
  // Senior members: an endorsement document, not the staff assessment.
  await assert.rejects(headAction(person(HOD, 'SM'), id, { action: 'recommend', comment: 'Yes.', document: null }), /endorsement document/)
  assert.equal((await headAction(person(HOD, 'SM'), id, recommend)).next, 2)
  assert.equal((await headAction(person(DEAN, 'SM'), id, recommend)).next, 3)
  assert.equal((await headAction(person(PROVOST, 'SM'), id, recommend)).next, 4)
})

test('senior staff can save a draft, which stays with them until they submit', async () => {
  const me = person(SS_APPLICANT, 'SS')
  const d = application({ submit: false, papers: [], details: { highestQualification: 'HND' } })
  checkApplicant(me, d)
  const id = await saveApplication(me, d, null)
  assert.equal(Number((await loadPromotion(id))!.promoStatus), 0, 'a draft, not with the head')
  const done = application()
  checkApplicant(me, done)
  await saveApplication(me, done, id)
  assert.equal(Number((await loadPromotion(id))!.promoStatus), 1, 'submitted to the head of department')
})

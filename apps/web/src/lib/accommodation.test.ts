// The accommodation forms' points rules (files/forms, Application Form for
// Accommodation – Senior Members / Senior Staff).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accommodationApplySchema, accommodationAssessSchema, allocationSummary, categoryFor, computePoints, monthsBetween, suggestRank } from './accommodation'
import type { PointsInput } from './accommodation'

const base: PointsInput = {
  category: 'SM',
  appointDate: '2016-01-15',
  asOf: '2026-01-15', // 120 months
  statusRank: '',
  presentType: 'NONE',
  occupiedSince: null,
  studyFrom: null,
  studyTo: null,
  married: false,
  children: 0,
  dutyPost: '',
  dutySince: null,
}

test('categories and months', () => {
  assert.equal(categoryFor('SM'), 'SM')
  assert.equal(categoryFor('ss'), 'SS')
  assert.equal(categoryFor('JS'), null)
  assert.equal(monthsBetween('2016-01-15', '2026-01-15'), 120)
  assert.equal(monthsBetween('2016-01-15', '2026-01-14'), 119)
  assert.equal(monthsBetween(null, '2026-01-14'), 0)
})

test('status: ranks from designations', () => {
  assert.equal(suggestRank('SM', 'SENIOR LECTURER'), 'Senior Lecturer')
  assert.equal(suggestRank('SM', 'Associate Professor'), 'Assoc. Professor')
  assert.equal(suggestRank('SM', 'PROFESSOR'), 'Professors')
  assert.equal(suggestRank('SM', 'SENIOR ASSISTANT REGISTRAR'), 'Senior Asst. Registrar')
  assert.equal(suggestRank('SM', 'JUNIOR ASSISTANT REGISTRAR'), 'Junior Asst. Registrar')
  assert.equal(suggestRank('SS', 'CHIEF ADMINISTRATIVE ASSISTANT'), 'Chief Technician and analogous grades')
  assert.equal(suggestRank('SS', 'PRINCIPAL TECHNICIAN'), 'Principal Technician and analogous grades')
  assert.equal(suggestRank('SS', 'SENIOR HALL ASSISTANT'), 'Senior Technician and analogous grades')
  assert.equal(suggestRank('SS', 'TECHNICIAN'), 'Technician and analogous grades')
})

test('senior members: status, service, not accommodated, family, duty', () => {
  const p = computePoints({ ...base, statusRank: 'Senior Lecturer', married: true, children: 7, dutyPost: 'HOD', dutySince: '2024-06-01' })
  assert.equal(p.status, 25)
  assert.equal(p.service, 120) // 1 a month
  assert.equal(p.accommodation, 120) // not accommodated: 1 per month of service
  assert.equal(p.family, 2 + 5) // children capped at five
  assert.equal(p.duty, 3) // more than a year at post
  assert.equal(p.total, 25 + 120 + 120 + 7 + 3)
  assert.equal(computePoints({ ...base, dutyPost: 'DEAN', dutySince: '2025-06-01' }).duty, 0) // under a year
})

test('senior members: study leave earns 1 point per 3 months', () => {
  // 24 months of the 120 on study leave: 96 + 8.
  assert.equal(computePoints({ ...base, studyFrom: '2018-01-15', studyTo: '2020-01-15' }).service, 104)
})

test('senior members: present accommodation by where they live', () => {
  const since = { occupiedSince: '2020-01-15' } // 72 months
  assert.equal(computePoints({ ...base, ...since, presentType: 'OFF_CAMPUS' }).accommodation, 24)
  assert.equal(computePoints({ ...base, ...since, presentType: 'ON_CAMPUS' }).accommodation, 12)
  assert.equal(computePoints({ ...base, ...since, presentType: 'TEMPORARY' }).accommodation, 36)
})

test('senior staff: 2 points a year, accommodation by service, no duty points', () => {
  const ss = { ...base, category: 'SS' as const, appointDate: '2016-07-01' } // 9 years 6 months = 114 months
  const p = computePoints({ ...ss, statusRank: 'Principal Technician and analogous grades', presentType: 'UNIVERSITY', married: true, children: 2, dutyPost: 'HOD', dutySince: '2020-01-01' })
  assert.equal(p.status, 30)
  assert.equal(p.service, 18)
  assert.equal(p.accommodation, 2 * 38) // 2 points per 3 months of service
  assert.equal(p.family, 4)
  assert.equal(p.duty, 0)
  assert.equal(computePoints({ ...ss, presentType: 'JUNIOR_STAFF' }).accommodation, 114)
  assert.equal(computePoints({ ...ss, presentType: 'NONE' }).accommodation, 114)
})

test('the form: preferences, present home, declaration', () => {
  const ok = { phone: '024', presentType: 'NONE', children: 0, preferences: ['B12'], signedName: 'Ama Mensah', agree: true }
  assert.equal(accommodationApplySchema.safeParse(ok).success, true)
  assert.equal(accommodationApplySchema.safeParse({ ...ok, preferences: ['', ''] }).success, false)
  assert.equal(accommodationApplySchema.safeParse({ ...ok, agree: false }).success, false)
  assert.equal(accommodationApplySchema.safeParse({ ...ok, presentType: 'ON_CAMPUS' }).success, false) // needs house and date
  assert.equal(accommodationApplySchema.safeParse({ ...ok, presentType: 'ON_CAMPUS', presentHouse: 'B4', occupiedSince: '2020-01-01' }).success, true)
  assert.equal(accommodationApplySchema.safeParse({ ...ok, presentType: 'UNIVERSITY', presentHouse: 'F2' }).success, true) // senior staff: no date needed
  assert.equal(accommodationApplySchema.safeParse({ ...ok, spouseStaffNo: 123 }).success, false) // joint only when married
})

test('allocation: details required once allocated, and summarised in one line', () => {
  const pts = { status: 25, service: 100, accommodation: 50, family: 4, duty: 0 }
  assert.equal(accommodationAssessSchema.safeParse({ points: pts, status: 'UNDER_REVIEW' }).success, true)
  const missing = accommodationAssessSchema.safeParse({ points: pts, status: 'ALLOCATED', allocation: { house: '14' } })
  assert.equal(missing.success, false)
  assert.deepEqual(missing.error!.issues.map((i) => i.path.join('.')).sort(), ['allocation.allocatedOn', 'allocation.location', 'allocation.type'])
  const ok = accommodationAssessSchema.parse({
    points: pts,
    status: 'ALLOCATED',
    allocation: { type: 'BUNGALOW', house: '14', block: 'Block B', location: 'Science Village', bedrooms: '3', allocatedOn: '2026-12-01', occupyBy: '2027-01-15', rent: '250.5' },
  })
  assert.equal(ok.allocation.bedrooms, 3)
  assert.equal(ok.allocation.rent, 250.5)
  assert.equal(allocationSummary(ok.allocation), 'Bungalow 14, Block B, Science Village (3 bedrooms)')
  assert.equal(allocationSummary({ ...ok.allocation, house: 'Bungalow 14' }), 'Bungalow 14, Block B, Science Village (3 bedrooms)', 'no doubled kind')
  assert.equal(
    accommodationAssessSchema.safeParse({ points: pts, status: 'ALLOCATED', allocation: { ...ok.allocation, occupyBy: '2026-11-01' } }).success,
    false,
    'taken up before it was allocated',
  )
})

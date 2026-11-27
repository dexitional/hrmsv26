// CV Writer formats (files/forms, "Approved Standard Curriculum Vitae Format").
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CV_ORDER, CV_TEMPLATES, ageOn, cvDataSchema, cvFormatFor, cvSaveSchema, emptyCv, sectionFilled, sectionQualifier, sectionTitle } from './cv'

test('each category gets its approved format', () => {
  assert.equal(cvFormatFor('SM', 'ACADEMIC'), 'TEACHING')
  assert.equal(cvFormatFor('SM', 'NON-ACADEMIC'), 'NON_TEACHING')
  assert.equal(cvFormatFor('SS', 'NON-ACADEMIC'), 'STAFF')
  assert.equal(cvFormatFor('JS', null), 'STAFF')
})

test('the formats have the approved sections, in order', () => {
  assert.equal(CV_ORDER.TEACHING.length, 18)
  assert.equal(CV_ORDER.NON_TEACHING.length, 17)
  assert.equal(CV_ORDER.STAFF.length, 15)
  // Teaching: teaching experience after workshops, supervision after committees; no papers.
  assert.deepEqual(CV_ORDER.TEACHING.slice(7, 12), ['workshops', 'teaching', 'publications', 'committees', 'supervision'])
  assert.ok(!CV_ORDER.TEACHING.includes('papers'))
  // Non-teaching: community service, then official mentoring.
  assert.deepEqual(CV_ORDER.NON_TEACHING.slice(11, 14), ['community', 'mentoring', 'memberships'])
  // Senior and junior staff: no leadership, mentoring, teaching or supervision.
  for (const k of ['leadership', 'mentoring', 'teaching', 'supervision'] as const) assert.ok(!CV_ORDER.STAFF.includes(k))
  for (const order of Object.values(CV_ORDER)) assert.deepEqual([order[0], order.at(-2), order.at(-1)], ['personal', 'referees', 'cvDate'])
})

test('titles and qualifiers follow each format’s wording', () => {
  assert.equal(sectionTitle('workshops', 'TEACHING'), 'Workshops/Conferences/Seminars Attended')
  assert.equal(sectionTitle('workshops', 'STAFF'), 'Workshops/Conferences/Seminars/CPDs Attended')
  assert.match(sectionTitle('qualifications', 'NON_TEACHING'), /Completed and Ongoing/)
  assert.match(sectionQualifier('employment', 'NON_TEACHING')!, /duties/)
  assert.equal(sectionQualifier('publications', 'TEACHING'), undefined)
  assert.equal(sectionQualifier('publications', 'STAFF'), 'if any')
})

test('data: defaults fill in, and at most three referees', () => {
  const d = emptyCv()
  assert.equal(d.personal.web.orcid, '')
  assert.deepEqual(d.memberships, { professional: [], associations: [] })
  assert.equal(cvDataSchema.parse({ personal: { name: 'A' } }).personal.sex, '')
  const ref = { name: 'R', position: '', address: '', phone: '', email: '' }
  assert.equal(cvSaveSchema.safeParse({ format: 'STAFF', data: { referees: [ref, ref, ref] } }).success, true)
  assert.equal(cvSaveSchema.safeParse({ format: 'STAFF', data: { referees: [ref, ref, ref, ref] } }).success, false)
  assert.equal(cvSaveSchema.safeParse({ format: 'OTHER', data: {} }).success, false)
})

test('section ticks and age', () => {
  const d = emptyCv()
  assert.equal(sectionFilled('publications', d), false)
  d.publications.books = '<p><br></p>'
  assert.equal(sectionFilled('publications', d), false)
  d.publications.books = '<p>A book</p>'
  assert.equal(sectionFilled('publications', d), true)
  assert.equal(ageOn('1982-05-21', '2026-05-20'), 43)
  assert.equal(ageOn('1982-05-21', '2026-05-21'), 44)
  assert.equal(ageOn('', '2026-05-21'), null)
})

test('printout design: five, defaulting to the official one', () => {
  assert.deepEqual([...CV_TEMPLATES], ['official', 'executive', 'academic', 'modern', 'timeline'])
  assert.equal(emptyCv().template, 'official')
  assert.equal(cvDataSchema.parse({ template: 'timeline' }).template, 'timeline')
  assert.equal(cvDataSchema.parse({ template: 'fancy' }).template, 'official')
})

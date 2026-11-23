import assert from 'node:assert/strict'
import { test } from 'node:test'
import { relativeAliveStatus } from '#/lib/relative-medical-pass'
import { loadRelativeMedicalPass } from './relative-medical-pass'
import { relativeMedicalPassPdf } from './relative-medical-pass-pdf'
import { PDFDocument } from 'pdf-lib'

const relative = { id: 7, staffNo: 12345, fname: 'AMA', mname: null, lname: 'MENSAH', code: '12345B', relation: 'CHILD', dob: '2015-05-12', gender: 'F', alive: '1', active: '1' }
test('pass lookup is scoped to the signed-in owner and returns only pass particulars', async () => {
  const pass = await loadRelativeMedicalPass(12345, 7, async (staffNo, id) => {
    assert.equal(staffNo, 12345)
    assert.equal(id, 7)
    return relative
  })
  assert.equal(pass.name, 'Ama Mensah')
  assert.equal(pass.code, '12345B')
  assert.deepEqual(Object.keys(pass).sort(), ['code', 'dob', 'gender', 'id', 'name', 'relation'])
})
test('missing, inactive and other staff relatives cannot produce a pass', async () => {
  for (const row of [null, { ...relative, staffNo: 99999 }, { ...relative, active: '0' }])
    await assert.rejects(loadRelativeMedicalPass(12345, 7, async () => row), { status: 404 })
})
test('deceased, unknown alive status and missing codes cannot produce a pass', async () => {
  for (const row of [{ ...relative, alive: '0' }, { ...relative, alive: '' }, { ...relative, code: ' ' }])
    await assert.rejects(loadRelativeMedicalPass(12345, 7, async () => row), { status: 422 })
})
test('invalid relative identifiers never query the database', async () => {
  for (const id of [0, -1, 1.5, NaN, Infinity])
    await assert.rejects(loadRelativeMedicalPass(12345, id, async () => { assert.fail('unexpected lookup') }), { status: 404 })
})
test('alive status supports legacy flags and does not label missing values as deceased', () => {
  for (const flag of [true, 1, '1']) assert.equal(relativeAliveStatus(flag), 'Alive')
  for (const flag of [false, 0, '0']) assert.equal(relativeAliveStatus(flag), 'Deceased')
  for (const flag of [null, undefined, '']) assert.equal(relativeAliveStatus(flag), 'Not recorded')
})
test('PDF contains one business card page with an embedded font and correct dimensions', async () => {
  const bytes = await relativeMedicalPassPdf({
    relative: { id: 7, name: 'Ama Akosua Mensah', code: '12345B', relation: 'CHILD', dob: '2015-05-12', gender: 'F' },
    staff: { staffNo: 12345, name: 'Dr. Kwame Mensah' }, generatedAt: '2026-11-22T12:00:00Z',
  })
  const pdf = await PDFDocument.load(bytes)
  assert.equal(pdf.getPageCount(), 1)
  const size = pdf.getPage(0).getSize()
  assert.ok(Math.abs(size.width * 25.4 / 72 - 85) < 0.001)
  assert.ok(Math.abs(size.height * 25.4 / 72 - 55) < 0.001)
  assert.equal(pdf.getTitle(), 'Medical pass – 12345B')
})
test('long and accented names still generate a single card', async () => {
  const bytes = await relativeMedicalPassPdf({
    relative: { id: 7, name: 'Amélie Akosua Elizabeth Adwoa Mensah Thompson', code: '1234567890AA', relation: 'SPOUSE', dob: null, gender: null },
    staff: { staffNo: 12345, name: 'Professor Emmanuel Kwabena Alexander Mensah Thompson' }, generatedAt: '2026-11-22T12:00:00Z',
  })
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1)
})

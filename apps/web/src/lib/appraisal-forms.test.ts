// The four official Form B versions (files/forms, Staff Performance Appraisal Form B).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appraisalFormFor, appraisalWorkflow, formCompetencies } from './appraisal-forms'

test('each category gets its form', () => {
  assert.equal(appraisalFormFor('SM', 'ACADEMIC'), 'SM_TEACHING')
  assert.equal(appraisalFormFor('SM', 'NON-ACADEMIC'), 'SM_NON_TEACHING')
  assert.equal(appraisalFormFor('SS', 'ACADEMIC'), 'SS')
  assert.equal(appraisalFormFor('js', null), 'JS')
})

test('the competencies on each form, in its order', () => {
  const ids = (c: Parameters<typeof formCompetencies>[0]) => formCompetencies(c).map((x) => x.id)
  assert.deepEqual(ids('SM_TEACHING'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  assert.deepEqual(ids('SM_NON_TEACHING'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  assert.deepEqual(ids('SS'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.deepEqual(ids('JS'), [1, 3, 4, 6, 7, 9, 11])
})

test('each form’s own wording', () => {
  const job = (c: Parameters<typeof formCompetencies>[0]) => formCompetencies(c)[0]!.bullets
  assert.equal(job('SM_TEACHING').length, 5)
  assert.match(job('SM_NON_TEACHING')[0]!, /administrative\/professional\/advisory/)
  assert.doesNotMatch(job('SS').join(' '), /teaching|research/)
  const service = (c: Parameters<typeof formCompetencies>[0]) => formCompetencies(c).find((x) => x.id === 2)!.bullets[0]!
  assert.match(service('SM_TEACHING'), /students’/)
  assert.match(service('SM_NON_TEACHING'), /staff\/students/)
  assert.match(service('SS'), /customers’/)
  const leading = (c: Parameters<typeof formCompetencies>[0]) => formCompetencies(c).find((x) => x.id === 10)!.bullets
  assert.equal(leading('SM_TEACHING').length, 6)
  assert.equal(leading('SS').length, 5, 'no community service for senior staff')
  const mentoring = formCompetencies('JS').at(-1)!
  assert.deepEqual([mentoring.optional, mentoring.bullets.length], [true, 0])
})

test('the workflow follows the form’s instructions', () => {
  const steps = appraisalWorkflow({ submittedAt: '2026-01-10' }, { status: 1, supSignedAt: '2026-02-01', meetingAt: '2026-02-05 10:00' })
  assert.deepEqual(
    steps.map((s) => [s.key, s.done]),
    [
      ['self', true],
      ['formB', true],
      ['scheduled', true],
      ['held', false],
      ['signed', false],
      ['copy', false],
      ['expectations', false],
    ],
  )
})

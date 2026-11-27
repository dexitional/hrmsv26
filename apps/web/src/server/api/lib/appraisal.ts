// Appraisals, kept in the legacy tables so the old portal's records read the same.
//
// On paper (and on screen) the forms are:
//   Form A: the staff member's self-appraisal (staff_self_appraisal).
//     app_status 1 = submitted, still editable by the staff member;
//     2 = countersigned by the supervisor, which happens when they complete Form B.
//   Form B: the supervisor's appraisal (staff_appraisal): one row per question
//     with the header (supervisor, year, purpose, summary, overall rating)
//     repeated on every row. app_status 1 = completed by the supervisor;
//     2 = commented on and signed by the staff member.
// Code names predate this: `formA*` / `loadFormA` / `saveFormA` / `formASchema`
// are the SUPERVISOR's form (Form B on screen) and `loadFormB` the self-appraisal.
//
// Form B now follows the official form for the appraisee's category
// (lib/appraisal-forms.ts): one row per competency (question_cat = the
// competency, question = 0), with form_code on every row. Older appraisals,
// one row per question (form_code NULL), still read as they were written.
import type { z } from 'zod'
import { appraisalFormFor, formCompetencies } from '#/lib/appraisal-forms'
import type { AppraisalFormCode } from '#/lib/appraisal-forms'
import type { appraisalMeetingSchema, formASchema } from '#/lib/schemas'
import { exec, one, rows, withTransaction } from './db'
import { nameSql } from './hr'
import { AppError } from './errors'
import { inbox } from './inbox'

export const EMPLOYEE_SIGNED = 'Employee Signed'
export const SUPERVISOR_SIGNED = 'Supervisor Signed'

export async function appraisalQuestions() {
  const list = await rows<{ questionId: number; question: string; catId: number; catName: string; whichStaff: number }>(
    `SELECT q.question_id, q.question, q.which_staff, c.cat_id, c.cat_name
       FROM appraisal_question q JOIN appraisal_cat c ON c.cat_id = q.cat_id ORDER BY c.cat_id, q.question_id`,
  )
  const cats = new Map<number, { catId: number; catName: string; questions: Array<{ questionId: number; question: string }> }>()
  for (const q of list) {
    if (!cats.has(q.catId)) cats.set(q.catId, { catId: q.catId, catName: q.catName, questions: [] })
    cats.get(q.catId)!.questions.push({ questionId: q.questionId, question: q.question })
  }
  return [...cats.values()]
}

/** One Form A per staff member and year (from its per-question rows). */
export async function formASummaries(staffNos: Array<number>, year?: string) {
  if (!staffNos.length) return []
  return rows<{ staffNo: number; year: string; status: number; supervisorName: string | null; supervisorsRank: string | null; supRating: string | null; purpose: string | null; activityDate: string }>(
    `SELECT staff_no, yr_onreview AS year, MIN(app_status) AS status, MAX(supervisor_name) AS supervisor_name, MAX(supervisors_rank) AS supervisors_rank,
            MAX(sup_rating) AS sup_rating, MAX(purpose_curr_review) AS purpose, MAX(activity_date) AS activity_date
       FROM staff_appraisal WHERE staff_no IN (${staffNos.map(() => '?').join(', ')})${year ? ' AND yr_onreview = ?' : ''}
      GROUP BY staff_no, yr_onreview ORDER BY yr_onreview DESC`,
    year ? [...staffNos, year] : staffNos,
  )
}

export async function loadFormA(staffNo: number, year: string) {
  const answers = await rows<Record<string, any>>(
    `SELECT a.app_id, a.question, a.question_cat, a.reply, a.eg, a.supervisor_name, a.supervisors_rank, a.supervisor_staff_no, a.yr_onreview,
            a.purpose_curr_review, a.purpose_note, a.form_code, a.curr_year_obj, a.dev_needs, a.overall_summary, a.sup_rating, a.sup_signed, a.emp_signed, a.emp_comments,
            a.app_status, a.sup_signed_at, a.emp_signed_at, a.activity_date, a.meeting_at, a.meeting_venue, a.meeting_held_on, a.expectations_at,
            q.question AS question_text, c.cat_name
       FROM staff_appraisal a LEFT JOIN appraisal_question q ON q.question_id = a.question LEFT JOIN appraisal_cat c ON c.cat_id = a.question_cat
      WHERE a.staff_no = ? AND a.yr_onreview = ? ORDER BY a.question_cat, a.question`,
    [staffNo, year],
  )
  const h = answers[0]
  if (!h) return null
  const formCode = (h.formCode || null) as AppraisalFormCode | null
  // The official form: one rating per competency, in the form's order, with its wording.
  const competencies = formCode
    ? formCompetencies(formCode).map((c) => {
        const row = answers.find((a) => Number(a.questionCat) === c.id)
        return { ...c, rating: row?.reply || null, example: row?.eg || null }
      })
    : null
  return {
    year,
    status: Math.min(...answers.map((a) => Number(a.appStatus) || 1)),
    formCode,
    supervisorName: h.supervisorName,
    supervisorsRank: h.supervisorsRank,
    supervisorStaffNo: h.supervisorStaffNo,
    purpose: h.purposeCurrReview,
    purposeNote: h.purposeNote,
    currYearObj: h.currYearObj,
    devNeeds: h.devNeeds,
    overallSummary: h.overallSummary,
    supRating: h.supRating,
    supSigned: h.supSigned,
    empSigned: h.empSigned,
    empComments: h.empComments,
    supSignedAt: h.supSignedAt ?? h.activityDate,
    empSignedAt: h.empSignedAt,
    meetingAt: h.meetingAt,
    meetingVenue: h.meetingVenue,
    meetingHeldOn: h.meetingHeldOn ? String(h.meetingHeldOn).slice(0, 10) : null,
    expectationsAt: h.expectationsAt,
    competencies,
    // Older appraisals: one rating per question, grouped by category.
    answers: formCode
      ? []
      : answers.map((a) => ({ questionId: Number(a.question), catId: Number(a.questionCat), catName: a.catName, question: a.questionText, rating: a.reply || null, example: a.eg || null })),
  }
}

/** The Form B a staff member is appraised on: from their staff group and, for senior members, the kind of post. */
export async function appraiseeFormCode(staffNo: number): Promise<AppraisalFormCode> {
  const s = await one<{ staffGroup: string | null; jobType: string | null }>(
    `SELECT COALESCE(cp.staff_group, s.staff_group) AS staff_group, j.type AS job_type
       FROM staff s LEFT JOIN promotion cp ON cp.id = s.promo_id LEFT JOIN job j ON j.id = COALESCE(cp.job_id, s.job_id) WHERE s.staff_no = ?`,
    [staffNo],
  )
  return appraisalFormFor(s?.staffGroup, s?.jobType)
}

/** The self-appraisal (Form A), with the name of the supervisor who countersigned it (if they have). */
export async function loadFormB(where: { id?: number; staffNo: number; year?: string }) {
  return one<Record<string, any>>(
    `SELECT a.app_self_id AS id, a.staff_no, a.supervisor_name, a.supervisors_rank, a.supervisor_staff_no, a.yr_onreview AS year, a.accomplishments,
            a.barriers_challenges, a.barriers_challenges_goal, a.strength_improvement, a.new_knowledge, a.other_information, a.sup_signed,
            a.emp_signed, a.app_status, a.sup_signed_at, COALESCE(a.emp_signed_at, a.activity_date) AS submitted_at, a.activity_date,
            IF(a.app_status >= 2 AND cs.staff_no IS NOT NULL, ${nameSql('cs')}, NULL) AS countersigned_by
       FROM staff_self_appraisal a LEFT JOIN staff cs ON cs.staff_no = a.supervisor_staff_no
      WHERE a.staff_no = ? AND ${where.id ? 'a.app_self_id = ?' : 'a.yr_onreview = ?'} ORDER BY a.app_self_id DESC LIMIT 1`,
    [where.staffNo, where.id ?? where.year],
  )
}

/**
 * Writes the supervisor's appraisal (Form B on screen), replacing an earlier one
 * the staff member has not yet signed, and countersigns the staff member's
 * self-appraisal (Form A) in the same step, which locks it against further edits.
 * The self-appraisal must be in first: Form B is written after reading it.
 */
export async function saveFormA(
  staffNo: number,
  year: string,
  d: z.output<typeof formASchema>,
  supervisor: { staffNo: number; name: string; rank: string | null },
) {
  const existing = await one<{ status: number; formCode: string | null; meetingAt: string | null; meetingVenue: string | null; meetingHeldOn: string | null; expectationsAt: string | null }>(
    `SELECT MAX(app_status) AS status, MAX(form_code) AS form_code, MAX(meeting_at) AS meeting_at, MAX(meeting_venue) AS meeting_venue,
            MAX(meeting_held_on) AS meeting_held_on, MAX(expectations_at) AS expectations_at
       FROM staff_appraisal WHERE staff_no = ? AND yr_onreview = ?`,
    [staffNo, year],
  )
  if (existing?.status && Number(existing.status) >= 2) throw new AppError('The staff member has already signed this appraisal, so it can no longer be changed.', 409)
  const self = await one<{ id: number }>('SELECT app_self_id AS id FROM staff_self_appraisal WHERE staff_no = ? AND yr_onreview = ? ORDER BY app_self_id DESC LIMIT 1', [staffNo, year])
  if (!self) throw new AppError(`The staff member has not submitted their ${year} self-appraisal (Form A) yet. Complete Form B once you have read it.`, 409)
  // The form for the staff member's category (kept if Form B is being changed).
  const formCode = ((existing?.formCode as AppraisalFormCode | null) ?? (await appraiseeFormCode(staffNo))) as AppraisalFormCode
  const competencies = formCompetencies(formCode)
  const given = new Map(d.ratings.map((r) => [r.competency, r]))
  const unrated = competencies.filter((c) => !c.optional && !given.get(c.id)?.rating)
  if (unrated.length) throw new AppError(`Rate every competency on the form. Not yet rated: ${unrated.map((c) => c.title).join(', ')}.`, 422)
  const wrongNa = competencies.filter((c) => !c.optional && given.get(c.id)?.rating === 'NA')
  if (wrongNa.length) throw new AppError(`“Not applicable” is only for competencies the form marks “where applicable”: ${wrongNa.map((c) => c.title).join(', ')}.`, 422)
  let countersigned = false
  await withTransaction(async (conn) => {
    await exec('DELETE FROM staff_appraisal WHERE staff_no = ? AND yr_onreview = ? AND app_status < 2', [staffNo, year], conn)
    for (const c of competencies) {
      const r = given.get(c.id)
      await exec(
        `INSERT INTO staff_appraisal (staff_no, supervisor_name, supervisors_rank, supervisor_staff_no, yr_onreview, purpose_curr_review, purpose_note, form_code,
            question_cat, question, reply, eg, curr_year_obj, dev_needs, overall_summary, sup_rating, sup_signed, sup_signed_at, app_status,
            meeting_at, meeting_venue, meeting_held_on, expectations_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, NOW(), 1, ?, ?, ?, ?)`,
        [
          staffNo,
          supervisor.name.slice(0, 100),
          supervisor.rank?.slice(0, 100) ?? null,
          supervisor.staffNo,
          year,
          d.purpose,
          d.purpose === 'Special' ? d.purposeNote : null,
          formCode,
          c.id,
          r?.rating ?? '',
          r?.example ?? null,
          d.currYearObj,
          d.devNeeds,
          d.overallSummary,
          d.supRating,
          SUPERVISOR_SIGNED,
          // Changing Form B keeps the meetings already arranged.
          existing?.meetingAt ?? null,
          existing?.meetingVenue ?? null,
          existing?.meetingHeldOn ?? null,
          existing?.expectationsAt ?? null,
        ],
        conn,
      )
    }
    // Countersign the self-appraisal (first time only; a later Form B edit keeps the original date).
    const signed = await exec(
      'UPDATE staff_self_appraisal SET sup_signed = ?, sup_signed_at = NOW(), supervisor_staff_no = ?, app_status = 2 WHERE app_self_id = ? AND app_status = 1',
      [SUPERVISOR_SIGNED, supervisor.staffNo, self.id],
      conn,
    )
    countersigned = signed.affectedRows > 0
  })
  return { count: competencies.length, countersigned, formCode }
}

/**
 * The process after Form B: the appraisal meeting (scheduled, then held) and,
 * once the staff member has signed, next year's expectations meeting.
 */
export async function recordAppraisalStep(staffNo: number, year: string, d: z.output<typeof appraisalMeetingSchema>) {
  const form = await one<{ status: number }>('SELECT MIN(app_status) AS status FROM staff_appraisal WHERE staff_no = ? AND yr_onreview = ?', [staffNo, year])
  if (!form?.status) throw new AppError('Complete the appraisal (Form B) first.', 409)
  const status = Number(form.status)
  if (d.step === 'expectations') {
    if (status < 2) throw new AppError('Schedule the expectations meeting once the staff member has signed the appraisal.', 409)
    await exec('UPDATE staff_appraisal SET expectations_at = ? WHERE staff_no = ? AND yr_onreview = ?', [d.at.replace('T', ' '), staffNo, year])
  } else if (d.step === 'schedule') {
    await exec('UPDATE staff_appraisal SET meeting_at = ?, meeting_venue = ? WHERE staff_no = ? AND yr_onreview = ?', [d.at.replace('T', ' '), d.venue, staffNo, year])
  } else {
    if (d.on > new Date().toISOString().slice(0, 10)) throw new AppError('The meeting cannot be recorded as held on a future date.', 422)
    await exec('UPDATE staff_appraisal SET meeting_held_on = ? WHERE staff_no = ? AND yr_onreview = ?', [d.on, staffNo, year])
  }
}

/** The staff particulars printed at the top of an appraisal form. */
export function appraisee(s: { staffNo: number; fullName: string; jobTitle: string | null; unitName: string | null; grade?: string | null }) {
  return { staffNo: s.staffNo, fullName: s.fullName, jobTitle: s.jobTitle, unitName: s.unitName, grade: s.grade ?? null }
}

/** A row in the staff member's portal inbox (legacy notification table, Latin-1). */
export function notifyStaff(staffNo: number, _action: string, title: string, message: string) {
  inbox({ staffNo, category: 'APPRAISAL', priority: 'IMPORTANT', title, message, link: '/portal/appraisal', linkLabel: 'Open my appraisal' })
}

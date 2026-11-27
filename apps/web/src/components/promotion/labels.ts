import type { PROMOTION_DETAIL_FIELDS } from '#/lib/schemas'

type Meta = { label: string; short?: boolean; hint?: string }

/** The senior member's dossier, worded as the old promotion form asked for it. */
export const DETAIL_LABELS: Record<(typeof PROMOTION_DETAIL_FIELDS)[number], Meta> = {
  presentRank: { label: 'Present rank', short: true },
  prEdate: { label: 'Effective date (present rank)', short: true },
  presentRankIfany: { label: 'Present position held (if any)', short: true },
  ppEdate: { label: 'Effective date (position held)', short: true },
  areaSpecialization: { label: 'Areas of specialization' },
  firstDegreeDetails: { label: 'Details of first degrees', hint: 'State when and where obtained, class and/or special distinctions' },
  pgDegreeDetails: { label: 'Details of postgraduate degrees', hint: 'State when and where obtained, class and/or special distinctions (if any)' },
  otherQualification: { label: 'Other qualifications with dates', hint: 'State when and where obtained' },
  prizesGrantAward: { label: 'Prizes, travel grants and awards, with dates' },
  previousPostDuties: { label: 'Previous posts and duties held, with dates' },
  researchMajorProjects: { label: 'Details of research or major projects undertaken, with dates' },
  teachingDutiesExperience: { label: 'Details of teaching experience in a university of equivalent level' },
  conferenceSeminarsEtc: { label: 'Conferences, seminars, symposia, workshops, etc. attended', hint: 'Give details of papers presented' },
  publicationsForPreviousPromotion: {
    label: 'Publications submitted in support of previous application for promotion',
    hint: 'Give details of books and articles and state exact references',
  },
  newPublicationSubmitted: {
    label: 'Publications submitted in support of current application for promotion',
    hint: 'Give details of books and articles and state exact references. Copies of articles and other publications (where possible) should accompany the application',
  },
  professionalMembershipBodies: { label: 'Membership of professional / learned bodies' },
  otherRelevantInfo: { label: 'Any other relevant information, with dates', hint: 'Public service, college or national committees, etc., on which you have served' },
  // Senior and junior staff form (Part I).
  highestQualification: { label: 'Highest academic/professional qualification possessed', short: true },
  lastDepartment: { label: 'Last department served', short: true },
  dutiesPerformed: { label: 'Duties performed in current designation/rank' },
  justification: { label: 'Justification for promotion' },
}

/** Where the old form worded a section differently for non-academic senior members. */
const NON_ACADEMIC: Partial<Record<(typeof PROMOTION_DETAIL_FIELDS)[number], Meta>> = {
  previousPostDuties: { label: 'Previous posts and duties held, with dates, before joining the University' },
  teachingDutiesExperience: { label: 'Posts and duties, with dates, held in this University' },
  conferenceSeminarsEtc: {
    label: 'Particulars of conferences, special seminars and workshops in which you have participated',
    hint: 'Please list papers you read (if any)',
  },
}

/**
 * Senior and junior staff apply on the Directorate of HR's "Application Form
 * for Promotion/Upgrading (Junior & Senior Staff)": Part I (applicant's
 * personal data, items i–xii) by the applicant; Parts II and III (general
 * assessment and recommendation) by the head/supervisor, confidentially.
 * Older staff files filled before this form keep their dossier wording.
 */
const STAFF: Partial<Record<(typeof PROMOTION_DETAIL_FIELDS)[number], Meta>> = {
  presentRank: { label: 'Current designation/rank', short: true },
  prEdate: { label: 'Date promoted to current designation/rank', short: true },
  highestQualification: { label: 'Highest academic/professional qualification possessed', short: true },
  lastDepartment: { label: 'Last department served', short: true },
  dutiesPerformed: { label: 'Duties performed in current designation/rank', hint: 'What you do in your present post: your main duties and responsibilities.' },
  justification: { label: 'Justification for promotion', hint: 'Why you merit promotion/upgrading: performance, added responsibility, qualifications, length of service…' },
  // Dossier wording of earlier staff files.
  areaSpecialization: { label: 'Area of work / specialization' },
  presentRankIfany: { label: 'Present position held (if any)', short: true },
  firstDegreeDetails: { label: 'Educational qualifications, with dates' },
  otherQualification: { label: 'Professional and other qualifications, with dates' },
  prizesGrantAward: { label: 'Awards, commendations and prizes, with dates' },
  previousPostDuties: { label: 'Previous posts and duties held, with dates, before joining the University' },
  teachingDutiesExperience: { label: 'Posts held in this University, with dates, and your present duties' },
  conferenceSeminarsEtc: { label: 'In-service training, courses, seminars and workshops attended, with dates' },
  professionalMembershipBodies: { label: 'Membership of professional bodies' },
  otherRelevantInfo: { label: 'Any other relevant information, with dates' },
}

/** The senior and junior staff form's two kinds of application. */
export const STAFF_KIND_LABELS: Record<string, string> = { PROMOTION: 'Promotion', UPGRADING: 'Upgrading' }

/** The head/supervisor's Part II on the senior and junior staff form. */
export const ASSESSMENT_FIELDS = [
  ['strengths', 'a', 'Strength(s)'],
  ['weaknesses', 'b', 'Weakness(es)'],
  ['jobKnowledge', 'c', 'Knowledge on the job'],
  ['interpersonal', 'd', 'Interpersonal relations'],
  ['punctuality', 'e', 'Punctuality and dependability'],
] as const

/**
 * Which promotion form an applicant fills: senior members' (academic or not),
 * or the senior and junior staff form ("staff").
 */
export type FormVariant = 'academic' | 'non-academic' | 'staff'
export const isStaffGroup = (group: string | null | undefined) => ['SS', 'JS'].includes(String(group ?? '').toUpperCase())
export const formVariant = (group: string | null | undefined, academic: boolean): FormVariant => (isStaffGroup(group) ? 'staff' : academic ? 'academic' : 'non-academic')

/** A dossier field's wording on the given form. */
export function dossierLabel(key: (typeof PROMOTION_DETAIL_FIELDS)[number], variant: FormVariant): Meta {
  return (variant === 'staff' ? STAFF[key] : variant === 'non-academic' ? NON_ACADEMIC[key] : undefined) ?? DETAIL_LABELS[key]
}

/** The long-answer sections of the form, in the old form's order (research for academic staff only). */
export function dossierSections(variant: FormVariant | boolean) {
  const v: FormVariant = typeof variant === 'boolean' ? (variant ? 'academic' : 'non-academic') : variant
  const order =
    v === 'staff'
      ? (['dutiesPerformed', 'justification'] as const)
      : ([
          'firstDegreeDetails',
          'pgDegreeDetails',
          'otherQualification',
          'prizesGrantAward',
          'previousPostDuties',
          ...(v === 'academic' ? (['researchMajorProjects'] as const) : []),
          'teachingDutiesExperience',
          'conferenceSeminarsEtc',
          'publicationsForPreviousPromotion',
          'newPublicationSubmitted',
          'professionalMembershipBodies',
          'otherRelevantInfo',
        ] as const)
  return order.map((key) => ({ key, ...dossierLabel(key, v) }))
}

/**
 * The approval path, as levels (staff_promotion.promo_status) with their step
 * names. Senior members: head → dean / director → provost / registrar → HR →
 * assessors → A&P board → decision. Senior and junior staff: head of
 * department → Directorate of HR → decision.
 */
export function journeySteps(staffRoute: boolean): Array<{ level: number; label: string }> {
  return staffRoute
    ? [
        { level: 1, label: 'Head of department' },
        { level: 4, label: 'Directorate of HR' },
        { level: 7, label: 'Decision' },
      ]
    : [
        { level: 1, label: 'Head of department' },
        { level: 2, label: 'Dean / Director' },
        { level: 3, label: 'Provost / Registrar' },
        { level: 4, label: 'HR' },
        { level: 5, label: 'Assessors' },
        { level: 6, label: 'A&P board' },
        { level: 7, label: 'Decision' },
      ]
}

export const TYPE_LABELS: Record<number, string> = { 0: 'Promotion', 1: 'Contract renewal', 2: 'Appointment' }
export const RETURN_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 8, label: 'Updated CV' },
  { value: 9, label: 'Updated papers' },
  { value: 11, label: 'Updated application form / letter' },
  { value: 10, label: 'CV, papers and application form' },
]

// The supervisor's Staff Performance Appraisal Form (Form B), as the UCC Staff
// Appraisal Policy issues it for each category (files/forms):
//   SM_TEACHING      Senior Members (Teaching) Category      12 competencies
//   SM_NON_TEACHING  Senior Members (Non-Teaching) Category  12 competencies
//   SS               Senior Staff Category                   11 competencies
//   JS               Junior Staff Category                    7 competencies
// The supervisor ticks one rating per competency (U, S, S, A, E) and gives
// examples that support it; the bullet points describe the competency.
// Competency numbers are the legacy appraisal_cat ids, so a rating is stored
// in staff_appraisal with question_cat = the competency and question = 0.

export const APPRAISAL_FORMS = ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'] as const
export type AppraisalFormCode = (typeof APPRAISAL_FORMS)[number]

export const FORM_TITLES: Record<AppraisalFormCode, string> = {
  SM_TEACHING: 'Senior Members (Teaching) Category',
  SM_NON_TEACHING: 'Senior Members (Non-Teaching) Category',
  SS: 'Senior Staff Category',
  JS: 'Junior Staff Category',
}

/** The form for the staff member being appraised: senior members by the kind of post, otherwise their staff group. */
export function appraisalFormFor(staffGroup: string | null | undefined, jobType: string | null | undefined): AppraisalFormCode {
  const g = (staffGroup ?? '').toUpperCase()
  if (g === 'JS') return 'JS'
  if (g === 'SS') return 'SS'
  return (jobType ?? '').toUpperCase() === 'ACADEMIC' ? 'SM_TEACHING' : 'SM_NON_TEACHING'
}

export type Competency = { id: number; title: string; bullets: Array<string>; optional?: boolean }

const ALL = (o: Partial<Record<AppraisalFormCode, Array<string>>> & { default: Array<string> }) => o

/** The competencies with their bullet points, per form. */
const BULLETS: Record<number, { title: string; bullets: ReturnType<typeof ALL>; forms: Array<AppraisalFormCode> }> = {
  1: {
    title: 'Job Knowledge/Functional and Technical Skills',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Has achieved required level of knowledge and skills in position-related areas',
        'Applies knowledge and skills to meet job requirements',
        'Keeps up to date in all relevant knowledge and skills areas to meet job requirements',
      ],
      SM_TEACHING: [
        'Has achieved required level of knowledge and skills in position-related areas',
        'Applies knowledge, skills and new technology in teaching',
        'Punctuality in class, timely marking and discussion of exercises, etc.',
        'Involves in research and dissemination of research findings',
        'Keeps up to date in all relevant knowledge and skills areas to meet job requirements',
      ],
      SM_NON_TEACHING: [
        'Has achieved required level of knowledge and skills in administrative/professional/advisory procedures',
        'Applies knowledge and skills to meet job requirements',
        'Keeps up to date in all relevant knowledge and skills areas to meet job requirements',
      ],
    }),
  },
  2: {
    title: 'Service Orientation',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS'],
    bullets: ALL({
      default: [
        'Actively seeks information to understand customers’ circumstances, problems, needs, and expectations',
        'Shares information with customers to build their understanding of issues and capabilities',
        'Responds quickly to meet customer needs and resolve problems',
        'Seeks opportunities to improve the products and/or services to meet customer needs',
      ],
      SM_TEACHING: [
        'Actively seeks information to understand students’ circumstances, problems, needs, and expectations',
        'Shares information with students to build their understanding of issues and capabilities',
        'Responds quickly to meet students’ needs and resolve problems',
        'Seeks opportunities to improve the products and/or services to meet students’ needs',
      ],
      SM_NON_TEACHING: [
        'Actively seeks information to understand staff/students’ circumstances, problems, needs, and expectations',
        'Shares information with staff/students to build their understanding of issues and capabilities',
        'Responds quickly to meet customer needs and resolve problems',
        'Seeks opportunities to improve the products and/or services to meet customer needs',
      ],
    }),
  },
  3: {
    title: 'Interpersonal Communication',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Relates well to all people – up, down, and across – internally and externally to the School/Department',
        'Establishes rapport; builds and maintains effective working relationships',
        'Practices attentive and active listening',
        'Uses diplomacy and tact; can diffuse high-tension situations comfortably',
      ],
      SM_NON_TEACHING: [
        'Relates well to all people – up, down, and across – internally and externally to the University/Department',
        'Establishes rapport; builds and maintains effective working relationships',
        'Practices attentive and active listening',
        'Uses diplomacy and tact; can diffuse high-tension situations comfortably',
      ],
    }),
  },
  4: {
    title: 'Initiating Action',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Readily takes action consistent with department objectives',
        'Looks for and takes advantage of opportunities to act beyond what is required',
        'Takes independent actions when appropriate',
        'Volunteers readily',
        'Suggests methods and procedures to improve departmental operation',
      ],
      SM_NON_TEACHING: [
        'Readily takes action consistent with University/Department objectives',
        'Looks for and takes advantage of opportunities to act beyond what is required',
        'Takes independent actions when appropriate',
        'Volunteers readily',
        'Suggests methods and procedures to improve departmental operation',
      ],
    }),
  },
  5: {
    title: 'Organizing and Planning',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS'],
    bullets: ALL({
      default: [
        'Prioritizes multiple activities and assignments effectively and adjusts as appropriate',
        'Determines tasks and secures appropriate resources to get things done',
        'Uses time effectively and stays focused to ensure work is completed',
        'Meets commitments and deadlines consistently',
      ],
    }),
  },
  6: {
    title: 'Quality of Work',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Accurately and carefully follows process/procedures for completing work',
        'Ensures a high-quality output of work (resulting in minimal acceptable/zero errors)',
        'Attentive to all details and aspects of a job or process to ensure a complete, high quality output',
      ],
    }),
  },
  7: {
    title: 'Work Habits',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Conducts work within the established (and accepted) department practices',
        'Conducts work according to the established and approved work schedule',
        'Demonstrates professionalism and workplace etiquette',
      ],
      SM_NON_TEACHING: [
        'Conducts work within the established (and accepted) University/Department practices',
        'Conducts work according to the established and approved work schedule',
        'Demonstrates professionalism and workplace etiquette',
      ],
    }),
  },
  8: {
    title: 'Decision Making',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS'],
    bullets: ALL({
      default: [
        'Identifies issues, problems and opportunities and determines that action is needed',
        'Probes all relevant sources to better understand problem, issue or opportunity',
        'Analyzes information and generates options for addressing issue, problem or opportunity',
        'Chooses appropriate action by evaluating options and considering implications in a timely manner',
        'Involves others as needed to ensure quality and commitment of decision',
      ],
    }),
  },
  9: {
    title: 'Composure',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Maintains effective performance under pressure',
        'Copes effectively and develops effective approaches to deal with pressure or stress',
        'Presents a positive disposition and maintains constructive interpersonal relationships when under stress',
      ],
    }),
  },
  10: {
    title: 'Leading Others',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS'],
    bullets: ALL({
      default: [
        'Inspires and guides individuals toward higher levels of performance',
        'Treats people with dignity, respect, and fairness',
        'Creates a climate in which people want to do their best',
        'Serves as a positive role model',
        'Operates with integrity, honesty, and courage',
      ],
      SM_TEACHING: [
        'Inspires and guides individuals toward higher levels of performance',
        'Treats people with dignity, respect, and fairness',
        'Creates a climate in which people want to do their best',
        'Serves as a positive role model',
        'Involves in active community service',
        'Operates with integrity, honesty, and courage',
      ],
      SM_NON_TEACHING: [
        'Inspires and guides individuals toward higher levels of performance',
        'Treats people with dignity, respect, and fairness',
        'Creates a climate in which people want to do their best',
        'Serves as a positive role model',
        'Actively involves in community service',
        'Operates with integrity, honesty, and courage',
      ],
    }),
  },
  11: {
    title: 'Mentoring Others',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING', 'SS', 'JS'],
    bullets: ALL({
      default: [
        'Clarifies expected behaviors and levels of performance',
        'Sets clear objectives and measures',
        'Provides the necessary information, support, and resources for staff to be effective',
        'Provides timely feedback and guidance on performance',
        'Works with employees to reinforce effective efforts and progress or improve performance',
      ],
      JS: [],
    }),
  },
  12: {
    title: 'Managing Performance of Others',
    forms: ['SM_TEACHING', 'SM_NON_TEACHING'],
    bullets: ALL({
      default: [
        'Works with individual to set performance goals and expectations',
        'Sets development plans',
        'Monitors performance progress',
        'Evaluates performance',
        'Plans and conducts performance appraisal',
      ],
    }),
  },
}

/** The junior staff form's own order. */
const JS_ORDER = [1, 3, 4, 6, 7, 9, 11]

/** The competencies of a form, in its order, with its wording. */
export function formCompetencies(code: AppraisalFormCode): Array<Competency> {
  const ids = code === 'JS' ? JS_ORDER : Object.keys(BULLETS).map(Number).filter((id) => BULLETS[id]!.forms.includes(code))
  return ids.map((id) => {
    const c = BULLETS[id]!
    return {
      id,
      // Junior staff: "Mentoring Others (Where Applicable)", with no bullet points.
      title: code === 'JS' && id === 11 ? 'Mentoring Others (Where Applicable)' : c.title,
      bullets: c.bullets[code] ?? c.bullets.default,
      optional: code === 'JS' && id === 11,
    }
  })
}

/** Ratings on the forms (the paper uses "S" for both Satisfactory and Successful; Successful is stored as X). */
export const RATING_DEFINITIONS: Array<{ code: 'U' | 'S' | 'X' | 'A' | 'E'; letter: string; label: string; definition: string }> = [
  { code: 'U', letter: 'U', label: 'Unsatisfactory', definition: 'Employee has not demonstrated improved work performance under the period of review.' },
  { code: 'S', letter: 'S', label: 'Satisfactory', definition: 'Performance standards are not fully achieved; employee fairly performs assigned duties.' },
  {
    code: 'X',
    letter: 'S',
    label: 'Successful',
    definition:
      'Work is fully satisfactory; employee consistently meets and occasionally may exceed performance standards. This represents the expected level of performance as established by the supervisor.',
  },
  { code: 'A', letter: 'A', label: 'Above Expectations', definition: 'Work is fully satisfactory and often exceeds performance standards.' },
  { code: 'E', letter: 'E', label: 'Exceptional', definition: 'Work performance consistently exceeds performance standards.' },
]

/** The performance appraisal process, as the form's instructions set it out. */
export const PROCESS_STEPS = [
  'Obtain and review self-appraisal from employee',
  'Complete Staff Performance Appraisal form for employee',
  'Schedule meeting to discuss the appraisal',
  'Conduct performance appraisal meeting',
  'Provide copy of signed Staff Performance Appraisal to employee',
  'Place signed Staff Performance Appraisal in the employee’s Departmental personnel file',
  'Schedule meeting to discuss performance expectations with employee for upcoming year',
] as const

export type WorkflowStep = { key: string; label: string; done: boolean; at?: string | null; note?: string }

/**
 * Where an appraisal is in that process. `self` is the self-appraisal (Form A),
 * `form` the supervisor's form (Form B) with its meeting dates.
 */
export function appraisalWorkflow(self: Record<string, any> | null | undefined, form: Record<string, any> | null | undefined): Array<WorkflowStep> {
  const signed = Number(form?.status ?? 0) >= 2
  return [
    { key: 'self', label: 'Self-appraisal (Form A) submitted and reviewed', done: Boolean(self), at: self?.submittedAt ?? null },
    { key: 'formB', label: 'Supervisor completes the appraisal (Form B)', done: Boolean(form), at: form?.supSignedAt ?? null },
    {
      key: 'scheduled',
      label: 'Appraisal meeting scheduled',
      done: Boolean(form?.meetingAt || form?.meetingHeldOn),
      at: form?.meetingAt ?? null,
      note: form?.meetingVenue ? `Venue: ${form.meetingVenue}` : undefined,
    },
    { key: 'held', label: 'Appraisal meeting held', done: Boolean(form?.meetingHeldOn), at: form?.meetingHeldOn ?? null },
    { key: 'signed', label: 'Employee comments and signs', done: signed, at: form?.empSignedAt ?? null },
    {
      key: 'copy',
      label: 'Signed copy provided to the employee and placed on file',
      done: signed,
      at: form?.empSignedAt ?? null,
      note: signed ? 'Available to print from the staff portal, and kept on file in the HRMS' : undefined,
    },
    {
      key: 'expectations',
      label: 'Meeting on performance expectations for the upcoming year scheduled',
      done: Boolean(form?.expectationsAt),
      at: form?.expectationsAt ?? null,
    },
  ]
}

// CV Writer: the University's approved standard CV formats (files/forms,
// "Approved Standard Curriculum Vitae Format"), one per staff category.
//
//   TEACHING      Senior members, teaching (academic staff) · 18 sections
//   NON_TEACHING  Senior members, non-teaching · 17 sections
//   STAFF         Senior and junior staff · 15 sections
//
// The three share most sections; they differ in which ones they include, the
// order, and a few titles and qualifiers. One CV is kept per staff member, so
// switching the format keeps everything typed: sections the chosen format
// leaves out are simply not printed.
import { z } from 'zod'

export const CV_FORMATS = ['TEACHING', 'NON_TEACHING', 'STAFF'] as const
export type CvFormat = (typeof CV_FORMATS)[number]

export const CV_FORMAT_INFO: Record<CvFormat, { label: string; title: string; approval: string }> = {
  TEACHING: {
    label: 'Senior Members (Teaching)',
    title: 'Format for Curriculum Vitae for Academic Staff',
    approval: 'Approved by the Academic Board as the standard CV format for teaching staff of the University.',
  },
  NON_TEACHING: {
    label: 'Senior Members (Non-Teaching)',
    title: 'Format for Curriculum Vitae for Non-Teaching Staff',
    approval: 'Approved by the Academic Board as the standard CV format for non-teaching staff of the University.',
  },
  STAFF: {
    label: 'Senior and Junior Staff',
    title: 'Curriculum Vitae for Junior/Senior Staff',
    approval: 'Approved as the standard CV format for junior and senior staff of the University.',
  },
}

/** The format for a staff member: senior members by the kind of post (academic or not); everyone else the staff format. */
export function cvFormatFor(staffGroup: string | null | undefined, jobType: string | null | undefined): CvFormat {
  if ((staffGroup ?? '').toUpperCase() !== 'SM') return 'STAFF'
  return (jobType ?? '').toUpperCase() === 'ACADEMIC' ? 'TEACHING' : 'NON_TEACHING'
}

// ---------------------------------------------------------------- Printout templates
//
// Five designs for the printout. Every one keeps the approved format: the same
// sections, in the same order and numbering, with the same particulars; they
// differ in the header, the headings and how entries are set out. All print in
// Arial Narrow on A4, like every printout in the system.

export const CV_TEMPLATES = ['official', 'executive', 'academic', 'modern', 'timeline'] as const
export type CvTemplate = (typeof CV_TEMPLATES)[number]

export const CV_TEMPLATE_INFO: Record<CvTemplate, { name: string; description: string; accent: string }> = {
  official: {
    name: 'Official',
    description: 'The approved format exactly as issued: plain headings, ruled tables, black on white.',
    accent: '#000000',
  },
  executive: {
    name: 'Executive',
    description: 'A navy name band with your current post and contacts, and clean open tables.',
    accent: '#172554',
  },
  academic: {
    name: 'Academic',
    description: 'A classic scholarly layout: centred name, ruled small-caps headings, dated entry lists.',
    accent: '#1f1f1f',
  },
  modern: {
    name: 'Modern',
    description: 'Numbered heading tiles, a split header with your contacts, and light ruled tables.',
    accent: '#1d4ed8',
  },
  timeline: {
    name: 'Timeline',
    description: 'Your career, education and training set along a dated timeline.',
    accent: '#0f766e',
  },
}

// ---------------------------------------------------------------- Data

const text = (max = 255) => z.string().trim().max(max).default('')
const html = text(60_000)
const flag = z.boolean().default(false)
const list = <T extends z.ZodTypeAny>(row: T, max: number, what: string) => z.array(row).max(max, `At most ${max} ${what}`).default([])

const membership = z.object({ name: text(255), joined: text(60) })

export const cvDataSchema = z.object({
  /** The printout design (see CV_TEMPLATES). */
  template: z.enum(CV_TEMPLATES).catch('official'),
  personal: z
    .object({
      name: text(200),
      dob: text(10),
      sex: text(10),
      nationality: text(80),
      hometown: text(120),
      religion: text(80),
      maritalStatus: text(40),
      permanentAddress: text(500),
      currentAddress: text(500),
      institutionalEmail: text(150),
      otherEmail: text(150),
      phones: text(120),
      web: z
        .object({
          uccDirectory: text(300),
          googleScholar: text(300),
          researchGate: text(300),
          publons: text(300),
          orcid: text(300),
          other: text(600),
        })
        .prefault({}),
    })
    .prefault({}),
  background: list(z.object({ institution: text(255), programme: text(255), period: text(60), ongoing: flag }), 40, 'programmes'),
  qualifications: list(z.object({ institution: text(255), qualification: text(255), awarded: text(60), ongoing: flag }), 40, 'qualifications'),
  employment: list(
    z.object({ period: text(80), employer: text(255), rank: text(200), position: text(255), duties: text(3000) }),
    40,
    'posts',
  ),
  leadership: list(z.object({ position: text(255), unit: text(255), period: text(80) }), 60, 'positions'),
  research: text(4000),
  achievements: list(z.object({ title: text(400), details: text(1000), date: text(60) }), 80, 'achievements'),
  workshops: list(z.object({ title: text(400), place: text(255), dates: text(80), role: text(120) }), 150, 'workshops'),
  teaching: html,
  publications: z.object({ journals: html, books: html, proceedings: html }).prefault({}),
  papers: z
    .object({ memos: html, reports: html, positionPapers: html, policies: html, books: html })
    .prefault({}),
  committees: list(z.object({ name: text(255), role: text(120), dates: text(80) }), 100, 'committees'),
  supervision: html,
  mentoring: html,
  community: list(z.object({ name: text(400), place: text(255), dates: text(80) }), 80, 'services'),
  memberships: z
    .object({ professional: list(membership, 30, 'bodies'), associations: list(membership, 30, 'associations') })
    .prefault({}),
  hobbies: text(1000),
  referees: list(
    z.object({ name: text(200), position: text(255), address: text(500), phone: text(60), email: text(150) }),
    3,
    'referees (the format allows a maximum of three)',
  ),
  cvDate: text(10),
})

export type CvData = z.output<typeof cvDataSchema>
export type CvInput = z.input<typeof cvDataSchema>

export const cvSaveSchema = z.object({ format: z.enum(CV_FORMATS), data: cvDataSchema })

export const emptyCv = (): CvData => cvDataSchema.parse({})

// ---------------------------------------------------------------- Sections

export type CvSectionKey =
  | 'personal'
  | 'background'
  | 'qualifications'
  | 'employment'
  | 'leadership'
  | 'research'
  | 'achievements'
  | 'workshops'
  | 'teaching'
  | 'publications'
  | 'papers'
  | 'committees'
  | 'supervision'
  | 'mentoring'
  | 'community'
  | 'memberships'
  | 'hobbies'
  | 'referees'
  | 'cvDate'

/** The approved order of sections in each format. */
export const CV_ORDER: Record<CvFormat, Array<CvSectionKey>> = {
  TEACHING: [
    'personal',
    'background',
    'qualifications',
    'employment',
    'leadership',
    'research',
    'achievements',
    'workshops',
    'teaching',
    'publications',
    'committees',
    'supervision',
    'mentoring',
    'community',
    'memberships',
    'hobbies',
    'referees',
    'cvDate',
  ],
  NON_TEACHING: [
    'personal',
    'background',
    'qualifications',
    'employment',
    'leadership',
    'research',
    'achievements',
    'workshops',
    'publications',
    'papers',
    'committees',
    'community',
    'mentoring',
    'memberships',
    'hobbies',
    'referees',
    'cvDate',
  ],
  STAFF: [
    'personal',
    'background',
    'qualifications',
    'employment',
    'research',
    'achievements',
    'workshops',
    'publications',
    'papers',
    'committees',
    'community',
    'memberships',
    'hobbies',
    'referees',
    'cvDate',
  ],
}

type PerFormat = string | Partial<Record<CvFormat, string>> & { default: string }

type SectionDef = {
  /** Heading as the approved format words it. */
  title: PerFormat
  /** A short name for the section list. */
  nav: string
  /** The format's own qualifier, printed in italics after the heading. */
  qualifier?: PerFormat
  /** Guidance shown beside the section while writing. */
  guide: PerFormat
  /** Practical tips, as bullet points. */
  tips?: Array<string>
  optional?: boolean
}

const pick = (v: PerFormat | undefined, f: CvFormat) => (v === undefined ? undefined : typeof v === 'string' ? v : (v[f] ?? v.default))

export const CV_SECTIONS: Record<CvSectionKey, SectionDef> = {
  personal: {
    nav: 'Personal information',
    title: 'Personal Information',
    guide: 'Your personal particulars, as the format lists them (a–i). Filled from your HR record; correct anything that is out of date.',
    tips: [
      'Give your current address as your College, Faculty/School, Directorate, Department, Centre or Unit.',
      'Lead with your institutional (UCC) email address, then any other.',
      'Your age is worked out from your date of birth on the date of the CV.',
    ],
  },
  background: {
    nav: 'Education background',
    title: 'Educational and Professional Background (Completed and Ongoing)',
    guide: 'Every programme you have attended or are attending, with the institution and the period of study.',
    tips: ['Example: UCC · M.Ed/MPhil (Adm. in Higher Edu) · 2010–2014.', 'Tick “Ongoing” for a programme you are still on, and give the start year (e.g. 2023–date).', 'List the most recent first.'],
  },
  qualifications: {
    nav: 'Qualifications',
    title: { default: 'Educational and Professional Qualification', NON_TEACHING: 'Educational and Professional Qualification (Completed and Ongoing)' },
    guide: 'The qualifications awarded, with the awarding institution and the date awarded.',
    tips: [
      'Example: UCC · M.Ed/MPhil (Adm. in Higher Edu) · 2014.',
      'Include professional certificates (e.g. ICAG, CIPS, CIMG) as well as academic ones.',
      'Write the qualification in full the first time (e.g. Master of Philosophy in Higher Education Administration).',
    ],
  },
  employment: {
    nav: 'Employment history',
    title: 'Employment History',
    qualifier: {
      default: 'With most recent place first and with date(s), rank and position(s) held, if any',
      NON_TEACHING: 'With most recent place first and with date(s), rank and position(s) held, if any and duties',
    },
    guide: {
      default: 'Each post you have held, most recent first, with the dates, your rank and any position held.',
      NON_TEACHING: 'Each post you have held, most recent first, with the dates, your rank, any position held and your duties.',
    },
    tips: ['Rank is your grade (e.g. Senior Administrative Assistant); position is the role (e.g. Faculty Officer).', 'Use “to date” for the post you hold now.'],
  },
  leadership: {
    nav: 'Leadership positions',
    title: { default: 'Leadership and Administrative Positions Held', TEACHING: 'Leadership and Administrative Position(s) Held with dates' },
    guide: 'Headships and other leadership or administrative appointments, with the unit and dates.',
    tips: ['Examples: Head of Department, Coordinator, Examinations Officer, Hall Master/Mistress, Acting Director.'],
  },
  research: {
    nav: 'Research interests',
    title: 'Research Interest/Areas of Specialization',
    guide: {
      default: 'Your research interests or areas of specialization.',
      STAFF: 'Your areas of specialization at work (and any research interest).',
    },
    tips: ['Keep it short: a few phrases separated by semicolons, or one short paragraph.'],
  },
  achievements: {
    nav: 'Achievements & awards',
    title: 'Achievements/Awards/Grants',
    qualifier: { default: 'if any, with date(s)', TEACHING: 'if any, with date(s) (scholarship, post-doctoral studies, sabbatical leave)' },
    guide: {
      default: 'Achievements, awards and grants, each with its date.',
      TEACHING: 'Achievements, awards and grants, each with its date, including scholarships, post-doctoral studies and sabbatical leave.',
    },
    tips: ['Name the awarding body and, for a grant, the amount and your role (e.g. Principal Investigator).'],
  },
  workshops: {
    nav: 'Workshops & conferences',
    title: { default: 'Workshops/Conferences/Seminars/CPDs Attended', TEACHING: 'Workshops/Conferences/Seminars Attended' },
    qualifier: 'dates, place and role played',
    guide: 'Each workshop, conference, seminar or CPD programme, with the dates, the place and the role you played.',
    tips: ['Role: participant, presenter, facilitator, resource person, organiser, rapporteur…', 'Most recent first.'],
  },
  teaching: {
    nav: 'Teaching & courses',
    title: 'Teaching Experiences/Courses Taught',
    guide: 'Courses you have taught, with the course code, title, level and academic years; and any other teaching experience.',
    tips: ['Example: EDA 801 Higher Education Administration (MPhil) · 2019/2020 – date.', 'Group by programme or level if the list is long.'],
  },
  publications: {
    nav: 'Publications',
    title: 'Publications',
    qualifier: { default: 'if any', TEACHING: '' },
    guide: 'Your publications, under the three headings of the format.',
    tips: [
      'Use one referencing style throughout (e.g. APA 7th edition), most recent first.',
      'Give the DOI or link where there is one.',
      'Mark works that are accepted or in press as such.',
    ],
  },
  papers: {
    nav: 'Papers',
    title: 'Papers',
    guide: 'Memos, reports, position papers, policy documents, books and modules you have written, if any.',
    tips: ['Give the title, who it was written for, and the date.'],
  },
  committees: {
    nav: 'Committees & boards',
    title: { default: 'Engagements on Committees/Boards', TEACHING: 'Engagements on Committee/Board' },
    qualifier: { default: 'name of committee/board, role played, dates', STAFF: 'name of committee/board, role played, dates, if any' },
    guide: 'Committees and boards you serve or have served on, with your role and the dates.',
    tips: ['Role: chairperson, secretary, member…'],
  },
  supervision: {
    nav: 'Supervision',
    title: 'Supervision',
    qualifier: 'undergraduate and postgraduate; completed and or ongoing',
    guide: 'Students you have supervised or are supervising, undergraduate and postgraduate, completed and ongoing.',
    tips: ['Group by level (PhD, MPhil, undergraduate) and give the number completed and ongoing, or list the students and thesis titles.'],
  },
  mentoring: {
    nav: 'Mentoring',
    title: 'Official Mentoring Role',
    guide: 'Official mentoring roles you have held, e.g. mentor to newly recruited staff or students, with the dates.',
  },
  community: {
    nav: 'Community service',
    title: 'Community Service',
    qualifier: { default: 'name of service with dates and place', TEACHING: 'name of service, dates and place' },
    guide: 'Service to your community, church, district or the nation, with the dates and the place.',
  },
  memberships: {
    nav: 'Memberships',
    title: 'Membership of Professional Bodies/Association',
    qualifier: 'name of the body and date joined',
    guide: 'Professional bodies and associations you belong to, each with the date you joined.',
    tips: ['Professional body: e.g. Institute of Chartered Accountants, Ghana.', 'Association: e.g. Senior Staff Association, Ghana (SSA-UoG).'],
  },
  hobbies: { nav: 'Hobbies & interests', title: 'Hobbies/Interest', qualifier: 'optional', guide: 'Optional. A few hobbies or interests.', optional: true },
  referees: {
    nav: 'Referees',
    title: 'Referees',
    qualifier: 'maximum of three',
    guide: 'Up to three referees, with their position, address and contacts.',
    tips: ['Ask your referees before you list them.', 'At least one should be a supervisor or head who knows your work.'],
  },
  cvDate: { nav: 'Date of CV', title: 'Date of CV', guide: 'The date of this CV. Update it whenever you change the CV.' },
}

export const sectionNav = (k: CvSectionKey) => CV_SECTIONS[k].nav
export const sectionTitle = (k: CvSectionKey, f: CvFormat) => pick(CV_SECTIONS[k].title, f)!
export const sectionQualifier = (k: CvSectionKey, f: CvFormat) => pick(CV_SECTIONS[k].qualifier, f) || undefined
export const sectionGuide = (k: CvSectionKey, f: CvFormat) => pick(CV_SECTIONS[k].guide, f)!

export const PUBLICATION_PARTS = [
  ['journals', 'Refereed Journal Articles'],
  ['books', 'Books, Technical Reports, Research Projects, Book Chapters, Modules'],
  ['proceedings', 'Conference proceedings'],
] as const

export const PAPER_PARTS = [
  ['memos', 'Memos'],
  ['reports', 'Reports'],
  ['positionPapers', 'Position Paper'],
  ['policies', 'Policy documents'],
  ['books', 'Books, modules'],
] as const

export const WEB_PARTS = [
  ['uccDirectory', 'UCC web directory'],
  ['googleScholar', 'Google Scholar profile'],
  ['researchGate', 'ResearchGate profile'],
  ['publons', 'Publons (Web of Science) profile'],
  ['orcid', 'ORCID iD'],
  ['other', 'Other'],
] as const

export const PROMOTION_NOTE = 'Applicants (for promotion) should upload their pictures and academic information on UCC Web Directory.'

const blank = (html: string) => !html || !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()

/** Whether a section has anything in it (drives the ticks in the section list). */
export function sectionFilled(k: CvSectionKey, d: CvData): boolean {
  switch (k) {
    case 'personal':
      return Boolean(d.personal.name && d.personal.dob && (d.personal.institutionalEmail || d.personal.otherEmail))
    case 'publications':
      return Object.values(d.publications).some((v) => !blank(v))
    case 'papers':
      return Object.values(d.papers).some((v) => !blank(v))
    case 'memberships':
      return d.memberships.professional.length + d.memberships.associations.length > 0
    case 'teaching':
    case 'supervision':
    case 'mentoring':
      return !blank(d[k])
    case 'research':
    case 'hobbies':
    case 'cvDate':
      return Boolean(d[k])
    default:
      return (d[k] as Array<unknown>).length > 0
  }
}

/** The section is empty but rich text; helper for printing. */
export const isBlankHtml = blank

/** Age in whole years on a date (YYYY-MM-DD strings). */
export function ageOn(dob: string, on: string): number | null {
  const b = new Date(dob)
  const d = new Date(on || new Date().toISOString().slice(0, 10))
  if (Number.isNaN(b.getTime()) || Number.isNaN(d.getTime())) return null
  let age = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) age--
  return age >= 0 && age < 120 ? age : null
}

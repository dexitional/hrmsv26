// Applications for University accommodation (bungalows and flats), on the
// University's two forms (files/forms):
//   SM  "Application Form for Accommodation – Senior Members"
//   SS  "Application Form for Accommodation – Senior Staff"
// Junior staff have no form. Points are worked out from the form's rules when
// the staff member applies ("claimed"); the Directorate of HR checks them
// ("assessed") and decides. Shared by the portal, the admin and the printout.
import { z } from 'zod'

export const ACCOMMODATION_CATEGORIES = ['SM', 'SS'] as const
export type AccommodationCategory = (typeof ACCOMMODATION_CATEGORIES)[number]

export const CATEGORY_INFO: Record<AccommodationCategory, { label: string; form: string; maxPreferences: number; marks: string }> = {
  SM: { label: 'Senior Members', form: 'Application Form for Accommodation – Senior Members', maxPreferences: 9, marks: 'abcdefghi' },
  SS: { label: 'Senior Staff', form: 'Application Form for Accommodation – Senior Staff', maxPreferences: 8, marks: 'ABCDEFGH' },
}

/** The form for a staff group, or null (junior staff have none). */
export const categoryFor = (staffGroup: string | null | undefined): AccommodationCategory | null => {
  const g = (staffGroup ?? '').toUpperCase()
  return g === 'SM' ? 'SM' : g === 'SS' ? 'SS' : null
}

// ---------------------------------------------------------------- Status points

/** Senior members: the form's status point table (overleaf), by rank. */
export const SM_STATUS: Array<{ rank: string; points: number; match: RegExp }> = [
  { rank: 'Professors', points: 35, match: /^professor$/ },
  { rank: 'Registrar', points: 35, match: /^registrar$/ },
  { rank: 'Librarian', points: 35, match: /^(university )?librarian$/ },
  { rank: 'Finance Officer', points: 35, match: /^(finance officer|director of finance)$/ },
  { rank: 'Director of Development', points: 35, match: /^director of (physical )?development/ },
  { rank: 'Director of Medical Services', points: 35, match: /^director of (medical|health) services/ },
  { rank: 'Deputy Finance Officer', points: 30, match: /^deputy (finance officer|director of finance)/ },
  { rank: 'Assoc. Professor', points: 30, match: /^assoc(iate|\.)? professor/ },
  { rank: 'Works Maintenance Engineer', points: 30, match: /works (and )?maintenance engineer/ },
  { rank: 'Deputy Registrar', points: 30, match: /^deputy registrar/ },
  { rank: 'Deputy Librarian', points: 30, match: /^deputy librarian/ },
  { rank: 'Senior Asst. Registrar', points: 25, match: /^senior ass(istan)?t\.? registrar/ },
  { rank: 'Senior Lecturer', points: 25, match: /^senior lecturer/ },
  { rank: 'Senior Research Fellow', points: 25, match: /^senior research fellow/ },
  { rank: 'Senior Medical Officer', points: 25, match: /^senior medical officer/ },
  { rank: 'Internal Auditor', points: 25, match: /internal auditor/ },
  { rank: 'Senior Accountant', points: 25, match: /^senior accountant/ },
  { rank: 'Lecturer', points: 20, match: /^lecturer/ },
  { rank: 'Medical Officer', points: 20, match: /^medical officer/ },
  { rank: 'Estate Officer', points: 20, match: /estate officer/ },
  { rank: 'Research Officer', points: 20, match: /^research officer/ },
  { rank: 'Assistant Registrar', points: 20, match: /^ass(istan)?t\.? registrar/ },
  { rank: 'Assistant Librarian', points: 20, match: /^ass(istan)?t\.? librarian/ },
  { rank: 'Accountant', points: 20, match: /^accountant/ },
  { rank: 'Assistant Accountant', points: 18, match: /^ass(istan)?t\.? accountant/ },
  { rank: 'Assistant Lecturer', points: 18, match: /^ass(istan)?t\.? lecturer/ },
  { rank: 'Assistant Research Fellow', points: 18, match: /^ass(istan)?t\.? research fellow/ },
  { rank: 'Junior Asst. Librarian', points: 18, match: /^junior ass(istan)?t\.? librarian/ },
  { rank: 'Junior Asst. Registrar', points: 18, match: /^junior ass(istan)?t\.? registrar/ },
  { rank: 'Junior Asst. Accountant', points: 18, match: /^junior ass(istan)?t\.? accountant/ },
]

/** Senior staff: four bands of grades. */
export const SS_STATUS: Array<{ rank: string; points: number; match: RegExp }> = [
  { rank: 'Chief Technician and analogous grades', points: 35, match: /^chief\b/ },
  { rank: 'Principal Technician and analogous grades', points: 30, match: /^principal\b/ },
  { rank: 'Senior Technician and analogous grades', points: 25, match: /^senior\b/ },
  { rank: 'Technician and analogous grades', points: 20, match: /./ },
]

export const statusTable = (c: AccommodationCategory) => (c === 'SM' ? SM_STATUS : SS_STATUS)
export const statusPoints = (c: AccommodationCategory, rank: string | null | undefined) => statusTable(c).find((s) => s.rank === rank)?.points ?? 0

/** The rank on the form that matches a designation, if one does (HR confirms it). */
export function suggestRank(c: AccommodationCategory, jobTitle: string | null | undefined): string {
  const t = (jobTitle ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!t) return ''
  return statusTable(c).find((s) => s.match.test(t))?.rank ?? ''
}

// ---------------------------------------------------------------- Present accommodation

export const PRESENT_TYPES = ['OFF_CAMPUS', 'ON_CAMPUS', 'TEMPORARY', 'UNIVERSITY', 'JUNIOR_STAFF', 'NONE'] as const
export type PresentType = (typeof PRESENT_TYPES)[number]

export const PRESENT_OPTIONS: Record<AccommodationCategory, Array<{ value: PresentType; label: string; rule: string }>> = {
  SM: [
    { value: 'OFF_CAMPUS', label: 'University bungalow/flat off campus', rule: '1 point for every 3 months of stay off campus' },
    { value: 'ON_CAMPUS', label: 'University bungalow/flat on campus', rule: '1 point for every 6 months of stay on campus' },
    { value: 'TEMPORARY', label: 'Temporary University accommodation', rule: '1 point for every 2 months of stay in the temporary accommodation' },
    { value: 'NONE', label: 'Not accommodated by the University', rule: '1 point for every month of service within the University' },
  ],
  SS: [
    { value: 'UNIVERSITY', label: 'Living in University accommodation', rule: '2 points for every 3 months of service to the University' },
    { value: 'JUNIOR_STAFF', label: 'Staying in a junior staff bungalow/flat', rule: '1 point for each month of service to the University' },
    { value: 'NONE', label: 'Not accommodated by the University', rule: '1 point for each month of service to the University' },
  ],
}

/** Present accommodation whose points run from the date of occupation (senior members). */
export const STAY_COUNTS: ReadonlyArray<string> = ['OFF_CAMPUS', 'ON_CAMPUS', 'TEMPORARY']

export const DUTY_POSTS = ['PROVOST', 'DEAN', 'HOD'] as const
export const DUTY_LABELS: Record<(typeof DUTY_POSTS)[number], string> = { PROVOST: 'Provost', DEAN: 'Dean', HOD: 'Head of Department' }

// ---------------------------------------------------------------- Points

export type Points = { status: number; service: number; accommodation: number; family: number; duty: number; total: number }
export const POINT_HEADS: Record<AccommodationCategory, Array<{ key: Exclude<keyof Points, 'total'>; label: string }>> = {
  SM: [
    { key: 'status', label: 'A. Status points' },
    { key: 'service', label: 'B. Service points' },
    { key: 'accommodation', label: 'C. Present accommodation' },
    { key: 'family', label: 'D. Family points' },
    { key: 'duty', label: 'E. Duty points' },
  ],
  SS: [
    { key: 'status', label: '7. Status points' },
    { key: 'service', label: '8. Service points' },
    { key: 'family', label: '9. Family points' },
    { key: 'accommodation', label: '10. Present accommodation' },
  ],
}

const toDate = (s: string | null | undefined) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s) || s.startsWith('0000')) return null
  const d = new Date(`${s.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Whole months from one date to another (0 if either is missing or the order is reversed). */
export function monthsBetween(from: string | null | undefined, to: string | null | undefined): number {
  const a = toDate(from)
  const b = toDate(to)
  if (!a || !b || b < a) return 0
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
  if (b.getUTCDate() < a.getUTCDate()) m--
  return Math.max(0, m)
}

export type PointsInput = {
  category: AccommodationCategory
  /** Date of taking up University appointment. */
  appointDate: string | null
  /** The date the points are worked out on (the application date). */
  asOf: string
  statusRank: string
  presentType: PresentType
  occupiedSince: string | null
  studyFrom: string | null
  studyTo: string | null
  married: boolean
  children: number
  dutyPost: string
  dutySince: string | null
}

/** The points the form's rules give. Each part comes with how it was reached. */
export function computePoints(i: PointsInput): Points & { notes: Record<string, string> } {
  const serviceMonths = monthsBetween(i.appointDate, i.asOf)
  const notes: Record<string, string> = {}
  const status = statusPoints(i.category, i.statusRank)
  notes.status = i.statusRank ? `${i.statusRank}: ${status} points` : 'Rank not chosen'
  let service = 0
  let accommodation = 0
  let duty = 0
  const kids = Math.min(Math.max(0, Math.floor(i.children || 0)), 5)
  const family = (i.married ? 2 : 0) + kids
  notes.family = `${i.married ? 'Married: 2' : 'Not married: 0'} + ${kids} for ${kids === 1 ? 'one child' : `${kids} children`}${i.category === 'SS' ? ' or wards' : ''} (up to five)`

  if (i.category === 'SM') {
    // Approved study leave with pay earns 1 point per 3 months instead of 1 per month.
    const studyStart = i.studyFrom && i.appointDate && i.studyFrom < i.appointDate ? i.appointDate : i.studyFrom
    const studyEnd = i.studyTo && i.studyTo > i.asOf ? i.asOf : i.studyTo
    const study = Math.min(monthsBetween(studyStart, studyEnd), serviceMonths)
    service = serviceMonths - study + Math.floor(study / 3)
    notes.service = study
      ? `${serviceMonths - study} months of service at 1 point + ${study} months of study leave at 1 point per 3 months`
      : `${serviceMonths} months of service at 1 point a month`
    const stay = monthsBetween(i.occupiedSince, i.asOf)
    const per = { OFF_CAMPUS: 3, ON_CAMPUS: 6, TEMPORARY: 2 } as Record<string, number>
    if (i.presentType in per) {
      accommodation = Math.floor(stay / per[i.presentType]!)
      notes.accommodation = `${stay} months in present accommodation at 1 point per ${per[i.presentType]} months`
    } else {
      accommodation = serviceMonths
      notes.accommodation = `Not accommodated: ${serviceMonths} months of service at 1 point a month`
    }
    const atPost = monthsBetween(i.dutySince, i.asOf)
    duty = i.dutyPost && atPost > 12 ? 3 : 0
    notes.duty = i.dutyPost ? `${DUTY_LABELS[i.dutyPost as keyof typeof DUTY_LABELS] ?? i.dutyPost}, ${atPost} months at post${duty ? '' : ' (more than a year needed)'}` : 'No special duties'
  } else {
    const years = Math.floor(serviceMonths / 12)
    service = 2 * years
    notes.service = `${years} years of service at 2 points a year`
    if (i.presentType === 'UNIVERSITY') {
      accommodation = 2 * Math.floor(serviceMonths / 3)
      notes.accommodation = `In University accommodation: ${serviceMonths} months of service at 2 points per 3 months`
    } else {
      accommodation = serviceMonths
      notes.accommodation = `${i.presentType === 'JUNIOR_STAFF' ? 'In a junior staff bungalow/flat' : 'Not accommodated'}: ${serviceMonths} months of service at 1 point a month`
    }
  }
  return { status, service, accommodation, family, duty, total: status + service + accommodation + family + duty, notes }
}

// ---------------------------------------------------------------- Lifecycle

export const ACCOMMODATION_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'ALLOCATED', 'NOT_ALLOCATED', 'WITHDRAWN'] as const
export type AccommodationStatus = (typeof ACCOMMODATION_STATUSES)[number]
export const STATUS_LABELS: Record<AccommodationStatus, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  ALLOCATED: 'Allocated',
  NOT_ALLOCATED: 'Not allocated',
  WITHDRAWN: 'Withdrawn',
}
export const STATUS_TONES: Record<AccommodationStatus, 'info' | 'warning' | 'success' | 'danger' | 'neutral'> = {
  SUBMITTED: 'info',
  UNDER_REVIEW: 'warning',
  ALLOCATED: 'success',
  NOT_ALLOCATED: 'danger',
  WITHDRAWN: 'neutral',
}
/** Applications the staff member can still change or withdraw. */
export const EDITABLE: ReadonlyArray<AccommodationStatus> = ['SUBMITTED']
/** Applications that are still open (one at a time per staff member). */
export const OPEN: ReadonlyArray<AccommodationStatus> = ['SUBMITTED', 'UNDER_REVIEW']

// ---------------------------------------------------------------- Validation

const date = z.preprocess((v) => (v === '' || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date').nullable())

export const accommodationApplySchema = z
  .object({
    phone: z.string().trim().min(1, 'Required').max(60),
    statusRank: z.string().trim().max(80).default(''),
    presentType: z.enum(PRESENT_TYPES),
    presentHouse: z.string().trim().max(120).default(''),
    occupiedSince: date.default(null),
    studyFrom: date.default(null),
    studyTo: date.default(null),
    married: z.boolean().default(false),
    spouseStaffNo: z.preprocess((v) => (v === '' || v == null ? null : Number(v)), z.number().int().positive().nullable()).default(null),
    children: z.coerce.number().int().min(0, 'Not below 0').max(30),
    dutyPost: z.enum(['', ...DUTY_POSTS]).default(''),
    dutySince: date.default(null),
    // Field-level checks, so they show together with the others on an incomplete form.
    preferences: z
      .array(z.string().trim().max(120))
      .max(9)
      .default([])
      .refine((ps) => ps.some((p) => p), 'Give at least one bungalow/flat you are willing to occupy'),
    signedName: z.string().trim().min(3, 'Type your full name to sign').max(200),
    agree: z.boolean().refine((v) => v, 'Confirm the declaration'),
  })
  .superRefine((d, ctx) => {
    if (['OFF_CAMPUS', 'ON_CAMPUS', 'TEMPORARY', 'UNIVERSITY'].includes(d.presentType) && !d.presentHouse)
      ctx.addIssue({ code: 'custom', path: ['presentHouse'], message: 'Give your present bungalow/flat number' })
    // Senior members' points for present accommodation run from the date they moved in.
    if (STAY_COUNTS.includes(d.presentType) && !d.occupiedSince) ctx.addIssue({ code: 'custom', path: ['occupiedSince'], message: 'When did you move in?' })
    if ((d.studyFrom && !d.studyTo) || (!d.studyFrom && d.studyTo)) ctx.addIssue({ code: 'custom', path: ['studyTo'], message: 'Give both dates of the study leave' })
    if (d.studyFrom && d.studyTo && d.studyTo < d.studyFrom) ctx.addIssue({ code: 'custom', path: ['studyTo'], message: 'The study leave ends after it starts' })
    if (d.dutyPost && !d.dutySince) ctx.addIssue({ code: 'custom', path: ['dutySince'], message: 'When did you take up the post?' })
    if (d.spouseStaffNo && !d.married) ctx.addIssue({ code: 'custom', path: ['spouseStaffNo'], message: 'A joint application is for a married couple' })
  })
export type AccommodationApply = z.output<typeof accommodationApplySchema>

const pts = z.coerce.number().int().min(0).max(2000)
export const APARTMENT_TYPES = ['BUNGALOW', 'FLAT', 'SEMI_DETACHED', 'APARTMENT', 'CHAMBER_HALL', 'OTHER'] as const
export type ApartmentType = (typeof APARTMENT_TYPES)[number]
export const APARTMENT_LABELS: Record<ApartmentType, string> = {
  BUNGALOW: 'Bungalow',
  FLAT: 'Flat',
  SEMI_DETACHED: 'Semi-detached house',
  APARTMENT: 'Apartment',
  CHAMBER_HALL: 'Chamber and hall',
  OTHER: 'Other',
}

const optDate = z.preprocess((v) => (v === '' || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date').nullable())
const optNum = (max: number) => z.preprocess((v) => (v === '' || v == null ? null : Number(v)), z.number().min(0).max(max).nullable())

/** The apartment allocated: required in part once the stage is Allocated. */
export const allocationSchema = z.object({
  type: z.enum(['', ...APARTMENT_TYPES]).default(''),
  house: z.string().trim().max(120).default(''),
  block: z.string().trim().max(80).default(''),
  location: z.string().trim().max(150).default(''),
  bedrooms: optNum(20).default(null),
  allocatedOn: optDate.default(null),
  occupyBy: optDate.default(null),
  rent: optNum(1_000_000).default(null),
  notes: z.string().trim().max(2000).default(''),
})
export type Allocation = z.output<typeof allocationSchema>

/** "Bungalow 14, Block B, Science Village (3 bedrooms)": the allocation in one line. */
export function allocationSummary(a: Partial<Allocation> | null | undefined): string {
  if (!a?.house) return ''
  const kind = a.type ? APARTMENT_LABELS[a.type as ApartmentType] : ''
  const name = kind && !a.house.toLowerCase().startsWith(kind.toLowerCase().split(' ')[0]!) ? `${kind} ${a.house}` : a.house
  const where = [a.block, a.location].filter(Boolean).join(', ')
  return `${name}${where ? `, ${where}` : ''}${a.bedrooms ? ` (${a.bedrooms} bedroom${Number(a.bedrooms) === 1 ? '' : 's'})` : ''}`
}

export const accommodationAssessSchema = z
  .object({
    points: z.object({ status: pts, service: pts, accommodation: pts, family: pts, duty: pts }),
    status: z.enum(['SUBMITTED', 'UNDER_REVIEW', 'ALLOCATED', 'NOT_ALLOCATED']),
    allocation: allocationSchema.prefault({}),
    remark: z.string().trim().max(2000).default(''),
  })
  .superRefine((d, ctx) => {
    if (d.status !== 'ALLOCATED') return
    const a = d.allocation
    if (!a.type) ctx.addIssue({ code: 'custom', path: ['allocation', 'type'], message: 'Choose the kind of apartment' })
    if (!a.house) ctx.addIssue({ code: 'custom', path: ['allocation', 'house'], message: 'Give the bungalow/flat number' })
    if (!a.location) ctx.addIssue({ code: 'custom', path: ['allocation', 'location'], message: 'Give where it is (estate or area)' })
    if (!a.allocatedOn) ctx.addIssue({ code: 'custom', path: ['allocation', 'allocatedOn'], message: 'Give the date of allocation' })
    if (a.allocatedOn && a.occupyBy && a.occupyBy < a.allocatedOn) ctx.addIssue({ code: 'custom', path: ['allocation', 'occupyBy'], message: 'On or after the date of allocation' })
  })
export type AccommodationAssess = z.output<typeof accommodationAssessSchema>

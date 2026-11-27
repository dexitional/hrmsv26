// Staff Reward and Recognition nominations (files/forms, "Staff Reward and
// Recognition Nomination Form"): a member of staff nominates a colleague in an
// area of award, describing why, following that area's criteria. HR keeps the
// areas and decides. Shared by the portal, the admin and the printout.
import { z } from 'zod'

export const NOMINATION_STATUSES = ['SUBMITTED', 'SHORTLISTED', 'AWARDED', 'NOT_SELECTED', 'WITHDRAWN'] as const
export type NominationStatus = (typeof NOMINATION_STATUSES)[number]
export const NOMINATION_LABELS: Record<NominationStatus, string> = {
  SUBMITTED: 'Submitted',
  SHORTLISTED: 'Shortlisted',
  AWARDED: 'Awarded',
  NOT_SELECTED: 'Not selected',
  WITHDRAWN: 'Withdrawn',
}
export const NOMINATION_TONES: Record<NominationStatus, 'info' | 'warning' | 'success' | 'danger' | 'neutral'> = {
  SUBMITTED: 'info',
  SHORTLISTED: 'warning',
  AWARDED: 'success',
  NOT_SELECTED: 'neutral',
  WITHDRAWN: 'neutral',
}

/** Who may be nominated in an area. */
export const ELIGIBLE = ['ALL', 'SM', 'SS', 'JS'] as const
export const ELIGIBLE_LABELS: Record<(typeof ELIGIBLE)[number], string> = { ALL: 'All staff', SM: 'Senior members', SS: 'Senior staff', JS: 'Junior staff' }

const blank = (html: string | null | undefined) => !html || !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
const text = (max: number) => z.string().trim().max(max).default('')

export const nominationSchema = z
  .object({
    nomineeStaffNo: z.coerce.number().int().positive('Choose the colleague you are nominating'),
    /** An area HR keeps, or (none chosen) the area in the nominator's own words. */
    areaId: z.preprocess((v) => (v === '' || v == null ? null : Number(v)), z.number().int().positive().nullable()).default(null),
    areaOther: text(150),
    nomineePhone: text(60),
    nomineeEmail: text(150),
    nominatorPhone: text(60),
    justification: z.string().max(60_000).refine((v) => !blank(v), 'Describe why your nominee should be considered'),
    attachments: z.array(z.object({ title: z.string().trim().min(1, 'Give the document a title').max(200), file: z.string().trim().min(1, 'Attach the PDF').max(500) })).max(10).default([]),
    consent: z.boolean().refine((v) => v, 'Tick the declaration to submit the nomination'),
  })
  .superRefine((d, ctx) => {
    if (!d.areaId && !d.areaOther) ctx.addIssue({ code: 'custom', path: ['areaId'], message: 'Choose the area of award' })
  })
export type NominationInput = z.output<typeof nominationSchema>

export const nominationDecisionSchema = z
  .object({
    status: z.enum(['SUBMITTED', 'SHORTLISTED', 'AWARDED', 'NOT_SELECTED']),
    remark: text(2000),
    awardTitle: text(200),
    awardedOn: z.preprocess((v) => (v === '' || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date').nullable()).default(null),
  })
  .superRefine((d, ctx) => {
    if (d.status === 'AWARDED' && !d.awardTitle) ctx.addIssue({ code: 'custom', path: ['awardTitle'], message: 'Give the award conferred' })
    if (d.status === 'AWARDED' && !d.awardedOn) ctx.addIssue({ code: 'custom', path: ['awardedOn'], message: 'Give the date of the award' })
  })

export const awardAreaSchema = z.object({
  title: z.string().trim().min(3, 'Give the area a title').max(150),
  criteria: text(5000),
  eligible: z.enum(ELIGIBLE).default('ALL'),
  active: z.boolean().default(true),
  sort: z.coerce.number().int().min(0).max(999).default(0),
})

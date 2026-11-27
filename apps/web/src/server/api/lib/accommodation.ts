// Accommodation applications (lib/accommodation.ts has the forms' rules):
// the applicant's particulars from their HR record, saving an application with
// its claimed points, and loading one for the portal, the admin and the printout.
import { CATEGORY_INFO, EDITABLE, OPEN, PRESENT_OPTIONS, categoryFor, computePoints, suggestRank } from '#/lib/accommodation'
import type { AccommodationApply, Allocation, Points } from '#/lib/accommodation'
import { properName } from '#/lib/text-case'
import { exec, insert, one, scalar } from './db'
import { AppError, notFound } from './errors'
import { PLACEMENT, nameSql } from './hr'

type R = Record<string, any>
const ymd = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !v.startsWith('0000') ? v.slice(0, 10) : null)
export const todayIso = () => new Date().toISOString().slice(0, 10)

/** The applicant as HR knows them, the form for their category, and what the form can be pre-filled with. */
export async function applicantContext(staffNo: number) {
  const s = await one<R>(
    `SELECT s.staff_no, ${nameSql()} AS full_name, COALESCE(cp.staff_group, s.staff_group) AS staff_group, j.title AS job_title,
            u.long_name AS unit_name, s.phone, NULLIF(s.first_appoint_date, '0000-00-00') AS appoint_date, s.mstatus
       FROM staff s ${PLACEMENT} WHERE s.staff_no = ?`,
    [staffNo],
  )
  if (!s) throw notFound('Staff member')
  const category = categoryFor(s.staffGroup)
  const [children, spouse, head] = await Promise.all([
    scalar(`SELECT COUNT(*) FROM staff_rel WHERE staff_no = ? AND active = '1' AND COALESCE(alive, '1') = '1' AND relation IN (${category === 'SS' ? "'CHILD', 'WARD'" : "'CHILD'"})`, [staffNo]),
    scalar("SELECT COUNT(*) FROM staff_rel WHERE staff_no = ? AND active = '1' AND relation = 'SPOUSE'", [staffNo]),
    one<R>(
      `SELECT COALESCE(NULLIF(p.title, ''), NULLIF(p.post, '')) AS title, NULLIF(p.start_date, '0000-00-00') AS start_date, u.long_name AS unit_name
         FROM position p LEFT JOIN unit u ON u.id = p.unit_id
        WHERE p.staff_no = ? AND p.active = '1' AND p.access = 'HEAD' AND (p.end_date IS NULL OR p.end_date >= CURDATE())
        ORDER BY p.start_date LIMIT 1`,
      [staffNo],
    ),
  ])
  const headTitle = `${head?.title ?? ''} ${head?.unitName ?? ''}`.toLowerCase()
  const dutyPost = !head ? '' : /provost/.test(headTitle) ? 'PROVOST' : /dean/.test(headTitle) ? 'DEAN' : /depart|head/.test(headTitle) ? 'HOD' : ''
  return {
    category,
    particulars: {
      staffNo: Number(s.staffNo),
      fullName: s.fullName as string,
      designation: properName(s.jobTitle) ?? '',
      unitName: properName(s.unitName) ?? '',
      phone: (s.phone ?? '').trim(),
      appointDate: ymd(s.appointDate),
      staffGroup: s.staffGroup as string | null,
    },
    suggested: {
      statusRank: category ? suggestRank(category, s.jobTitle) : '',
      married: String(s.mstatus ?? '').toUpperCase() === 'MARRIED' || Number(spouse) > 0,
      children: Number(children ?? 0),
      dutyPost: category === 'SM' ? dutyPost : '',
      dutySince: category === 'SM' && dutyPost ? ymd(head?.startDate) : null,
    },
  }
}

const parse = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== 'string') return fallback
  try {
    return JSON.parse(v) as T
  } catch {
    return fallback
  }
}

/** An application as the pages use it (JSON columns parsed, the points that count). */
export function shapeApplication(r: R): R & { married: boolean; children: number; preferences: Array<string>; claimedPoints: Points; assessedPoints: Points | null; points: number; allocation: Allocation | null } {
  const claimed = parse<Points>(r.claimedPoints, { status: 0, service: 0, accommodation: 0, family: 0, duty: 0, total: 0 })
  const assessed = r.assessedPoints ? parse<Points | null>(r.assessedPoints, null) : null
  return {
    ...r,
    married: Boolean(Number(r.married)),
    children: Number(r.children ?? 0),
    preferences: parse<Array<string>>(r.preferences, []),
    claimedPoints: claimed,
    assessedPoints: assessed,
    /** HR's total once assessed, otherwise the claimed one. */
    points: Number(r.assessedTotal ?? r.claimedTotal ?? 0),
    /** The apartment allocated, once the stage is Allocated. */
    allocation:
      r.status === 'ALLOCATED' && r.allocatedHouse
        ? {
            type: r.allocatedType ?? '',
            house: r.allocatedHouse,
            block: r.allocatedBlock ?? '',
            location: r.allocatedLocation ?? '',
            bedrooms: r.allocatedBedrooms === null || r.allocatedBedrooms === undefined ? null : Number(r.allocatedBedrooms),
            allocatedOn: ymd(r.allocatedOn),
            occupyBy: ymd(r.occupyBy),
            rent: r.allocatedRent === null || r.allocatedRent === undefined ? null : Number(r.allocatedRent),
            notes: r.allocationNotes ?? '',
          }
        : null,
  }
}

export const APPLICATION_COLUMNS = `a.*, NULLIF(a.appoint_date, '0000-00-00') AS appoint_date, u.full_name AS assessed_by_name`

export async function loadApplication(id: number) {
  const r = await one<R>(`SELECT ${APPLICATION_COLUMNS} FROM hrms_accommodation_applications a LEFT JOIN hrms_users u ON u.id = a.assessed_by WHERE a.id = ?`, [id])
  return r ? shapeApplication(r) : null
}

/** Makes (id null) or changes a staff member's application, with the points the form's rules give today. */
export async function saveApplication(staffNo: number, d: AccommodationApply, id: number | null) {
  const ctx = await applicantContext(staffNo)
  const category = ctx.category
  if (!category) throw new AppError('Accommodation applications are for senior members and senior staff. There is no form for your category.', 422)
  if (!PRESENT_OPTIONS[category].some((o) => o.value === d.presentType)) throw new AppError('Choose your present accommodation from the options on your form.', 422)
  const max = CATEGORY_INFO[category].maxPreferences
  const preferences = d.preferences.map((p) => p.trim()).filter(Boolean)
  if (preferences.length > max) throw new AppError(`The form takes up to ${max} bungalows/flats.`, 422)
  if (new Set(preferences.map((p) => p.toLowerCase())).size !== preferences.length) throw new AppError('Each bungalow/flat can be listed once.', 422)

  if (id) {
    const current = await one<{ staffNo: number; status: string }>('SELECT staff_no, status FROM hrms_accommodation_applications WHERE id = ?', [id])
    if (!current || Number(current.staffNo) !== staffNo) throw notFound('Application')
    if (!EDITABLE.includes(current.status as never)) throw new AppError('This application is with the Directorate of Human Resource and can no longer be changed.', 409)
  } else {
    const open = await scalar(`SELECT id FROM hrms_accommodation_applications WHERE staff_no = ? AND status IN (${OPEN.map(() => '?').join(', ')}) LIMIT 1`, [staffNo, ...OPEN])
    if (open) throw new AppError(`You already have an accommodation application in progress (#${open}). Change that one, or withdraw it first.`, 409)
  }

  // A married couple in the same category may apply on one form.
  let spouseName: string | null = null
  if (d.spouseStaffNo) {
    if (d.spouseStaffNo === staffNo) throw new AppError('Give your spouse’s staff number, not your own.', 422)
    const spouse = await one<R>(`SELECT ${nameSql()} AS full_name, COALESCE(cp.staff_group, s.staff_group) AS staff_group FROM staff s ${PLACEMENT} WHERE s.staff_no = ?`, [d.spouseStaffNo])
    if (!spouse) throw new AppError('No member of staff has that staff number.', 422)
    if (categoryFor(spouse.staffGroup) !== category) throw new AppError(`A joint application is for a married couple in the same staff category; your spouse is not one of the ${CATEGORY_INFO[category].label.toLowerCase()}.`, 422)
    spouseName = spouse.fullName
  }

  const sm = category === 'SM'
  const fields = {
    category,
    fullName: ctx.particulars.fullName,
    designation: ctx.particulars.designation || null,
    unitName: ctx.particulars.unitName || null,
    phone: d.phone,
    appointDate: ctx.particulars.appointDate,
    statusRank: d.statusRank || null,
    presentType: d.presentType,
    presentHouse: d.presentHouse || null,
    occupiedSince: d.presentType === 'NONE' || d.presentType === 'JUNIOR_STAFF' ? null : d.occupiedSince,
    studyFrom: sm ? d.studyFrom : null,
    studyTo: sm ? d.studyTo : null,
    married: d.married ? 1 : 0,
    spouseStaffNo: d.spouseStaffNo,
    spouseName,
    children: Math.min(d.children, 30),
    dutyPost: sm && d.dutyPost ? d.dutyPost : null,
    dutySince: sm && d.dutyPost ? d.dutySince : null,
    preferences: JSON.stringify(preferences),
    signedName: d.signedName,
  }
  const points = computePoints({
    category,
    appointDate: ctx.particulars.appointDate,
    asOf: todayIso(),
    statusRank: d.statusRank,
    presentType: d.presentType,
    occupiedSince: fields.occupiedSince,
    studyFrom: fields.studyFrom,
    studyTo: fields.studyTo,
    married: d.married,
    children: d.children,
    dutyPost: fields.dutyPost ?? '',
    dutySince: fields.dutySince,
  })
  const { notes: _notes, ...claimed } = points
  const values = { ...fields, claimedPoints: JSON.stringify(claimed), claimedTotal: claimed.total }
  if (id) {
    const sets = Object.keys(values).map((k) => `${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)} = ?`)
    await exec(`UPDATE hrms_accommodation_applications SET ${sets.join(', ')}, applied_at = NOW() WHERE id = ? AND status = 'SUBMITTED'`, [...Object.values(values), id])
    return { id, category, points: claimed }
  }
  const newId = await insert('hrms_accommodation_applications', { staffNo, status: 'SUBMITTED', ...values })
  return { id: newId, category, points: claimed }
}


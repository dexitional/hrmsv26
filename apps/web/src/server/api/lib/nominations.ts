// Staff Reward and Recognition nominations (lib/nominations.ts has the rules).
import { ELIGIBLE_LABELS } from '#/lib/nominations'
import type { NominationInput } from '#/lib/nominations'
import { properName } from '#/lib/text-case'
import { exec, insert, one, rows } from './db'
import { AppError, notFound } from './errors'
import { PLACEMENT, nameSql } from './hr'
import { cleanHtml } from './rich-text'

type R = Record<string, any>
const ACTIVE = "s.staff_status IN ('PERMANENT', 'TEMPORAL', 'CASUAL', 'PART-TIME', 'SECONDMENT', 'CONTRACT') AND COALESCE(s.flag_delete, 0) = 0"

/** Name, rank, unit and contacts, as the form asks for them. */
export async function staffParticulars(staffNo: number, activeOnly = false) {
  const s = await one<R>(
    `SELECT s.staff_no, ${nameSql()} AS full_name, j.title AS job_title, u.long_name AS unit_name, s.phone, LOWER(TRIM(COALESCE(NULLIF(s.ucc_mail, ''), s.email))) AS email,
            COALESCE(cp.staff_group, s.staff_group) AS staff_group
       FROM staff s ${PLACEMENT} WHERE s.staff_no = ?${activeOnly ? ` AND ${ACTIVE}` : ''}`,
    [staffNo],
  )
  if (!s) return null
  return {
    staffNo: Number(s.staffNo),
    fullName: s.fullName as string,
    rank: properName(s.jobTitle) ?? '',
    unit: properName(s.unitName) ?? '',
    phone: (s.phone ?? '').trim(),
    email: s.email ?? '',
    staffGroup: (s.staffGroup ?? '') as string,
  }
}

/** Colleagues to nominate, across the University: active staff by name or staff number. */
export async function searchStaff(q: string, exclude: number) {
  const t = q.trim()
  if (t.length < 2) return []
  const found = await rows<R>(
    `SELECT s.staff_no AS value, ${nameSql()} AS full_name, j.title AS job_title, u.long_name AS unit_name
       FROM staff s ${PLACEMENT}
      WHERE s.staff_no <> ? AND s.staff_no > 0 AND ${ACTIVE} AND (${nameSql()} LIKE ? OR s.staff_no LIKE ?)
      ORDER BY full_name LIMIT 20`,
    [exclude, `%${t}%`, `${t}%`],
  )
  return found.map((r) => ({ staffNo: Number(r.value), fullName: r.fullName, rank: properName(r.jobTitle) ?? '', unit: properName(r.unitName) ?? '' }))
}

export async function activeAreas() {
  return rows<R>('SELECT id, title, criteria, eligible FROM hrms_award_areas WHERE active = 1 ORDER BY sort, title')
}

const parse = (v: unknown) => {
  try {
    return typeof v === 'string' ? (JSON.parse(v) as Array<{ title: string; file: string }>) : []
  } catch {
    return []
  }
}

export function shapeNomination(r: R): R & { attachments: Array<{ title: string; file: string }>; year: number } {
  return { ...r, attachments: parse(r.attachments), year: Number(r.year) }
}

export async function loadNomination(id: number) {
  const r = await one<R>(
    `SELECT n.*, a.criteria AS area_criteria, u.full_name AS decided_by_name
       FROM hrms_award_nominations n LEFT JOIN hrms_award_areas a ON a.id = n.area_id LEFT JOIN hrms_users u ON u.id = n.decided_by WHERE n.id = ?`,
    [id],
  )
  return r ? shapeNomination(r) : null
}

/**
 * Makes (id null) or changes a nomination. Particulars are copied from the
 * record (contacts as the nominator gives them), the case is cleaned rich text.
 */
export async function saveNomination(nominatorNo: number, d: NominationInput, id: number | null) {
  if (d.nomineeStaffNo === nominatorNo) throw new AppError('Nominate a colleague: you cannot nominate yourself.', 422)
  const [nominee, nominator] = await Promise.all([staffParticulars(d.nomineeStaffNo, true), staffParticulars(nominatorNo)])
  if (!nominee) throw new AppError('Choose a current member of staff to nominate.', 422)
  if (!nominator) throw notFound('Staff member')
  let areaTitle = d.areaOther
  if (d.areaId) {
    const area = await one<R>('SELECT id, title, eligible, active FROM hrms_award_areas WHERE id = ?', [d.areaId])
    if (!area || !Number(area.active)) throw new AppError('That area of award is not open for nominations.', 422)
    if (area.eligible !== 'ALL' && area.eligible !== nominee.staffGroup.toUpperCase())
      throw new AppError(`“${area.title}” is for ${ELIGIBLE_LABELS[area.eligible as keyof typeof ELIGIBLE_LABELS].toLowerCase()}; ${nominee.fullName} is not one of them.`, 422)
    areaTitle = area.title
  }
  const year = new Date().getFullYear()
  const values = {
    nomineeStaffNo: nominee.staffNo,
    nomineeName: nominee.fullName,
    nomineeRank: nominee.rank || null,
    nomineeUnit: nominee.unit || null,
    nomineePhone: (d.nomineePhone || nominee.phone || '').slice(0, 60) || null,
    nomineeEmail: (d.nomineeEmail || nominee.email || '').slice(0, 150) || null,
    nominatorName: nominator.fullName,
    nominatorRank: nominator.rank || null,
    nominatorUnit: nominator.unit || null,
    nominatorPhone: (d.nominatorPhone || nominator.phone || '').slice(0, 60) || null,
    nominatorEmail: nominator.email || null,
    areaId: d.areaId,
    areaTitle: areaTitle.slice(0, 150),
    justification: cleanHtml(d.justification) ?? '',
    attachments: JSON.stringify(d.attachments),
  }
  const dup = await one<{ id: number }>(
    "SELECT id FROM hrms_award_nominations WHERE year = ? AND nominator_staff_no = ? AND nominee_staff_no = ? AND area_title = ? AND status <> 'WITHDRAWN' AND id <> ?",
    [year, nominatorNo, nominee.staffNo, values.areaTitle, id ?? 0],
  )
  if (dup) throw new AppError(`You have already nominated ${nominee.fullName} for “${values.areaTitle}” this year (#${dup.id}).`, 409)
  if (id) {
    const current = await one<{ nominatorStaffNo: number; status: string }>('SELECT nominator_staff_no, status FROM hrms_award_nominations WHERE id = ?', [id])
    if (!current || Number(current.nominatorStaffNo) !== nominatorNo) throw notFound('Nomination')
    if (current.status !== 'SUBMITTED') throw new AppError('The Directorate of Human Resource has taken this nomination up; it can no longer be changed.', 409)
    const cols = Object.keys(values).map((k) => `${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)} = ?`)
    await exec(`UPDATE hrms_award_nominations SET ${cols.join(', ')}, consent_at = NOW() WHERE id = ? AND status = 'SUBMITTED'`, [...Object.values(values), id])
    return { id, nominee }
  }
  // A withdrawn nomination of the same kind is replaced rather than duplicated (the unique key).
  await exec(
    "DELETE FROM hrms_award_nominations WHERE year = ? AND nominator_staff_no = ? AND nominee_staff_no = ? AND area_title = ? AND status = 'WITHDRAWN'",
    [year, nominatorNo, nominee.staffNo, values.areaTitle],
  )
  const newId = await insert('hrms_award_nominations', { year, status: 'SUBMITTED', nominatorStaffNo: nominatorNo, ...values, consentAt: new Date() })
  return { id: newId, nominee }
}

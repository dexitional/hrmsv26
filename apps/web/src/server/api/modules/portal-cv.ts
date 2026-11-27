// CV Writer (staff portal → Tools & Support). Staff write their CV in
// the University's approved standard format for their category; the first
// draft is filled from their HR record. See lib/cv.ts for the formats.
//   GET    /api/portal/cv    the saved CV (or none), the suggested format and the HR-record draft
//   PUT    /api/portal/cv    { format, data } save
//   DELETE /api/portal/cv    discard the saved CV (start again from the HR record)
import { Hono } from 'hono'
import { CV_FORMATS, cvDataSchema, cvFormatFor, cvSaveSchema, emptyCv } from '#/lib/cv'
import type { CvData, CvFormat } from '#/lib/cv'
import { properName } from '#/lib/text-case'
import { audit } from '../lib/audit'
import { exec, one } from '../lib/db'
import { requireStaffUser } from '../lib/portal'
import { cleanHtml } from '../lib/rich-text'
import { validate } from '../lib/validate'
import { listQualifications } from './staff-records'
import { loadStaffProfile } from './staff'

const say = (me: { fullName: string; staffNo: number }, what: string) => `Staff portal: ${me.fullName} (${me.staffNo}) ${what}`

type R = Record<string, any>
const year = (v: unknown) => (typeof v === 'string' && /^\d{4}/.test(v) && !v.startsWith('0000') ? v.slice(0, 4) : '')
const ymd = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !v.startsWith('0000') ? v.slice(0, 10) : '')
// HR keeps names in capitals.
const nice = (v: unknown) => (typeof v === 'string' && v.trim() ? (properName(v.trim()) ?? '') : '')
/** Institutions and qualifications: a lone short word is an acronym (ICAG, WAEC, KNUST) and stays in capitals. */
const named = (v: unknown) => {
  const t = typeof v === 'string' ? v.trim() : ''
  return /^[A-Z&.]{2,6}$/.test(t) ? t : nice(t)
}
const span = (from: string, to: string) => (from && to ? (from === to ? from : `${from}–${to}`) : from ? `${from}–date` : to)
const MARITAL: Record<string, string> = { MARRIED: 'Married', SINGLE: 'Single', WIDOW: 'Widowed', DIVORCED: 'Divorced', SEPARATED: 'Separated' }
const UCC = 'University of Cape Coast'

/** A first draft from the HR record: particulars, qualifications, posts held and positions. */
export async function cvFromHrRecord(staffNo: number): Promise<{ format: CvFormat; data: CvData }> {
  const [p, certs, job] = await Promise.all([
    loadStaffProfile(staffNo) as Promise<R>,
    listQualifications(staffNo) as Promise<Array<R>>,
    one<{ jobType: string | null }>(
      'SELECT j.type AS job_type FROM staff s LEFT JOIN promotion cp ON cp.id = s.promo_id LEFT JOIN job j ON j.id = COALESCE(cp.job_id, s.job_id) WHERE s.staff_no = ?',
      [staffNo],
    ),
  ])
  const d = emptyCv()
  d.personal = {
    ...d.personal,
    name: p.fullName ?? '',
    dob: ymd(p.dob),
    sex: p.gender === 'M' ? 'Male' : p.gender === 'F' ? 'Female' : '',
    nationality: nice(p.country) || nice(p.nationality),
    hometown: nice(p.hometown),
    religion: nice(p.religion) === 'Christianity' ? 'Christian' : nice(p.religion) === 'Islam' ? 'Muslim' : nice(p.religion),
    maritalStatus: MARITAL[String(p.mstatus ?? '').toUpperCase()] ?? '',
    permanentAddress: (p.paddress ?? '').trim(),
    currentAddress: [nice(p.unitName), `${UCC}, Cape Coast`].filter(Boolean).join(', '),
    institutionalEmail: (p.uccMail ?? '').trim().toLowerCase(),
    otherEmail: (p.email ?? '').trim().toLowerCase() === (p.uccMail ?? '').trim().toLowerCase() ? '' : (p.email ?? '').trim().toLowerCase(),
    phones: (p.phone ?? '').trim(),
  }
  for (const c of certs) {
    const programme = [named(c.qualify), c.specialize ? `(${nice(c.specialize)})` : ''].filter(Boolean).join(' ')
    const institution = named(c.institution)
    if (!programme && !institution) continue
    d.background.push({ institution, programme, period: span(year(c.startDate), year(c.endDate) || year(c.gradDate)), ongoing: false })
    d.qualifications.push({ institution, qualification: programme, awarded: year(c.gradDate) || year(c.endDate), ongoing: false })
  }
  // Posts held at UCC, most recent first. Successive records in the same rank
  // (renewals, upgrades) are one post, dated from the oldest of them.
  const posts = [...(p.elevations ?? [])].filter((e: R) => e.jobTitle && ymd(e.appointDate)).sort((a: R, b: R) => String(b.appointDate).localeCompare(String(a.appointDate)))
  const runs: Array<{ first: R; from: string }> = []
  for (const e of posts) {
    const last = runs.at(-1)
    if (last && last.first.jobTitle === e.jobTitle) last.from = year(e.appointDate)
    else runs.push({ first: e, from: year(e.appointDate) })
  }
  runs.forEach((r, i) => {
    d.employment.push({ period: span(r.from, i === 0 ? '' : runs[i - 1]!.from), employer: [UCC, nice(r.first.unitName)].filter(Boolean).join(', '), rank: nice(r.first.jobTitle), position: '', duties: '' })
  })
  // Positions held; repeated records of the same position in the same unit are one, from the first start to the last end.
  const today = new Date().toISOString().slice(0, 10)
  const held = new Map<string, { position: string; unit: string; from: string; to: string; ongoing: boolean }>()
  for (const pos of p.positions ?? []) {
    if (!pos.title) continue
    const end = ymd(pos.endDate)
    const ongoing = String(pos.active) === '1' && (!end || end >= today)
    const key = `${String(pos.title).toLowerCase()}|${String(pos.unitName ?? '').toLowerCase()}`
    const from = year(pos.startDate)
    const to = year(pos.endDate)
    const h = held.get(key)
    if (!h) held.set(key, { position: nice(pos.title), unit: nice(pos.unitName), from, to, ongoing })
    else {
      if (from && (!h.from || from < h.from)) h.from = from
      if (to > h.to) h.to = to
      h.ongoing ||= ongoing
    }
  }
  for (const h of held.values()) d.leadership.push({ position: h.position, unit: h.unit, period: span(h.from, h.ongoing ? '' : h.to) })
  d.cvDate = new Date().toISOString().slice(0, 10)
  return { format: cvFormatFor(p.curStaffGroup ?? p.staffGroup, job?.jobType), data: d }
}

const clean = (h: string) => cleanHtml(h) ?? ''

export const portalCvRoute = new Hono()
  .use(requireStaffUser)

  .get('/', async (c) => {
    const me = c.get('staff')
    c.header('Cache-Control', 'no-store')
    const [row, hr] = await Promise.all([
      one<{ format: string; data: string; updatedAt: string | null; createdAt: string }>('SELECT format, data, created_at, updated_at FROM hrms_staff_cvs WHERE staff_no = ?', [me.staffNo]),
      cvFromHrRecord(me.staffNo),
    ])
    let saved: { format: CvFormat; data: CvData; savedAt: string } | null = null
    if (row) {
      let raw: unknown = {}
      try {
        raw = JSON.parse(row.data)
      } catch {
        raw = {}
      }
      const parsed = cvDataSchema.safeParse(raw)
      saved = {
        format: (CV_FORMATS as ReadonlyArray<string>).includes(row.format) ? (row.format as CvFormat) : hr.format,
        data: parsed.success ? parsed.data : emptyCv(),
        savedAt: row.updatedAt ?? row.createdAt,
      }
    }
    return c.json({ staff: { staffNo: me.staffNo, fullName: me.fullName }, suggested: hr.format, saved, hr: hr.data })
  })
  .put('/', validate('json', cvSaveSchema), async (c) => {
    const me = c.get('staff')
    const { format, data } = c.req.valid('json')
    const d: CvData = {
      ...data,
      teaching: clean(data.teaching),
      supervision: clean(data.supervision),
      mentoring: clean(data.mentoring),
      publications: { journals: clean(data.publications.journals), books: clean(data.publications.books), proceedings: clean(data.publications.proceedings) },
      papers: {
        memos: clean(data.papers.memos),
        reports: clean(data.papers.reports),
        positionPapers: clean(data.papers.positionPapers),
        policies: clean(data.papers.policies),
        books: clean(data.papers.books),
      },
    }
    const json = JSON.stringify(d)
    if (json.length > 4_000_000) return c.json({ error: 'The CV is too long to save.' }, 413)
    const existed = await one('SELECT staff_no FROM hrms_staff_cvs WHERE staff_no = ?', [me.staffNo])
    await exec(
      'INSERT INTO hrms_staff_cvs (staff_no, format, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE format = VALUES(format), data = VALUES(data), updated_at = NOW()',
      [me.staffNo, format, json],
    )
    if (!existed) audit(null, 'create', 'cv', me.staffNo, say(me, 'started a CV in the CV Writer'))
    return c.json({ ok: true, savedAt: new Date().toISOString() })
  })
  .delete('/', async (c) => {
    const me = c.get('staff')
    await exec('DELETE FROM hrms_staff_cvs WHERE staff_no = ?', [me.staffNo])
    audit(null, 'delete', 'cv', me.staffNo, say(me, 'discarded their CV in the CV Writer'))
    return c.json({ ok: true })
  })

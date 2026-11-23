// Staff portal Inbox, on the legacy notification table (0047 adds priority,
// category, call to action, star, archive and a dedupe key). Every module's
// messages land here; rows written before the Inbox existed get a category
// and priority from their legacy type and priority.
//
// Scheduled reminders (daily job, inbox only — no SMS or email), each sent
// once per person per period through the dedupe key:
//   · leave entitlement: January, "your {year} annual leave is available";
//   · leave usage: 1 April / 1 July / 1 October to staff with no annual leave
//     taken or booked this year;
//   · counselling: February, the free and confidential counselling service;
//   · appraisal: November, the yearly staff appraisal;
//   · next rank: in the month of the appointment anniversary, years left to
//     the next rank (designation rank_years / next_job_id), or due now;
//   · appointment confirmation: yearly on the anniversary while it is pending,
//     and monthly in the last three months before the confirmation date.
import type { InboxCategory, InboxPriority } from '#/lib/inbox'
import { exec } from './db'
import { ACTIVE_IN } from './hr'

const latin1 = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '')

const LEGACY_TYPES: Record<string, InboxCategory> = {
  CIRCULAR: 'CIRCULAR',
  LEAVE: 'LEAVE',
  PROMOTION: 'PROMOTION',
  STUDY: 'STUDY',
  APPRAISAL: 'APPRAISAL',
  REQUEST: 'SUPPORT',
  PROCUREMENT: 'PROCUREMENT',
  DISCIPLINARY: 'DISCIPLINARY',
  VEHICLE: 'VEHICLE',
}

/** Old-portal rows without a type: the category from words in the title or action. */
const GUESS = `CASE
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%study%' OR CONCAT_WS(' ', n.title, n.action) LIKE '%intention%' THEN 'STUDY'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%leave%' THEN 'LEAVE'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%promot%' OR CONCAT_WS(' ', n.title, n.action) LIKE '%renewal%' THEN 'PROMOTION'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%apprais%' THEN 'APPRAISAL'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%circular%' THEN 'CIRCULAR'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%disciplin%' OR CONCAT_WS(' ', n.title, n.action) LIKE '%query%' THEN 'DISCIPLINARY'
  WHEN CONCAT_WS(' ', n.title, n.action) LIKE '%procure%' THEN 'PROCUREMENT'
  ELSE 'GENERAL' END`

/** SQL: a row's inbox category (its own, from the legacy type, or guessed from its title). */
export const CATEGORY_SQL = `COALESCE(n.category, CASE n.type ${Object.entries(LEGACY_TYPES)
  .map(([t, c]) => `WHEN '${t}' THEN '${c}'`)
  .join(' ')} ELSE ${GUESS} END)`

/** SQL: a row's priority (its own, or legacy priority 2 = important). */
export const PRIORITY_SQL = `COALESCE(n.hrms_priority, IF(n.priority = '2', 'IMPORTANT', 'REGULAR'))`

export interface InboxMessage {
  staffNo: number
  category: InboxCategory
  priority?: InboxPriority
  title: string
  message: string
  /** A call to action: a portal path and the button text. */
  link?: string | null
  linkLabel?: string | null
  /** Sent once: a second message with the same key is ignored. */
  dedupe?: string | null
}

/** Puts a message in a staff member's inbox (never fails the caller). */
export function inbox(m: InboxMessage) {
  void sendInbox(m).catch((err) => console.error('[inbox] failed:', err))
}

export async function sendInbox(m: InboxMessage) {
  const priority = m.priority ?? 'REGULAR'
  const r = await exec(
    `INSERT IGNORE INTO notification (type, staff_no, action, title, message, read_flag, priority, datetime, hrms_priority, category, link, link_label, dedupe)
     VALUES (?, ?, ?, ?, ?, '0', ?, NOW(), ?, ?, ?, ?, ?)`,
    [
      m.category,
      m.staffNo,
      latin1(m.linkLabel ?? m.category).slice(0, 255),
      latin1(m.title).slice(0, 600),
      latin1(m.message),
      priority === 'REGULAR' ? '1' : '2',
      priority,
      m.category,
      m.link ?? null,
      m.linkLabel ? latin1(m.linkLabel).slice(0, 80) : null,
      m.dedupe ?? null,
    ],
  )
  return r.affectedRows
}

// ---------------------------------------------------------------- Scheduled reminders

const ACTIVE = `s.staff_status IN ${ACTIVE_IN} AND COALESCE(s.flag_delete, 0) = 0 AND s.staff_no > 0`

/**
 * One reminder to many: INSERT IGNORE … SELECT, so people who already have
 * this period's message are skipped by the dedupe key. Returns rows added.
 */
async function bulk(opts: {
  category: InboxCategory
  priority: InboxPriority
  /** SQL expressions over s (staff), cp (current appointment), j (job), nx (next job). */
  title: string
  message: string
  link: string
  linkLabel: string
  dedupe: string
  from?: string
  where: string
  params?: Array<unknown>
  /** Limit to some staff (tests). */
  only?: Array<number>
}) {
  const only = opts.only?.length ? ` AND s.staff_no IN (${opts.only.map(() => '?').join(', ')})` : ''
  const r = await exec(
    `INSERT IGNORE INTO notification (type, staff_no, action, title, message, read_flag, priority, datetime, hrms_priority, category, link, link_label, dedupe)
     SELECT ?, s.staff_no, ?, ${opts.title}, ${opts.message}, '0', ?, NOW(), ?, ?, ?, ?, ${opts.dedupe}
       FROM staff s ${opts.from ?? ''}
      WHERE ${ACTIVE} AND ${opts.where}${only}`,
    [opts.category, opts.linkLabel, opts.priority === 'REGULAR' ? '1' : '2', opts.priority, opts.category, opts.link, opts.linkLabel, ...(opts.params ?? []), ...(opts.only ?? [])],
  )
  return r.affectedRows
}

const PLACED = 'LEFT JOIN promotion cp ON cp.id = s.promo_id LEFT JOIN job j ON j.id = COALESCE(cp.job_id, s.job_id) LEFT JOIN job nx ON nx.id = j.next_job_id'

/** Runs every reminder that is due today; returns how many each added. */
export async function sendScheduledReminders(today = new Date(), only?: Array<number>) {
  const y = today.getFullYear()
  const m = today.getMonth() + 1
  const d = today.getDate()
  const out: Record<string, number> = {}
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`

  // Leave entitlement for the year (January).
  if (m === 1)
    out.inbox_leave_entitlement = await bulk({
      category: 'LEAVE',
      priority: 'IMPORTANT',
      title: q(`Your ${y} annual leave is available`),
      message: q(
        `Your annual leave entitlement for ${y} is now available, together with any days carried over. See how many days you have and plan your leave with your head of unit early in the year.`,
      ),
      link: '/portal/leave',
      linkLabel: 'See my leave',
      dedupe: `CONCAT('leave-ent:', s.staff_no, ':${y}')`,
      where: '1 = 1',
      only,
    })

  // Leave usage nudges (1 April, 1 July, 1 October): no annual leave taken or booked this year.
  if ([4, 7, 10].includes(m) && d <= 7) {
    const quarter = m === 4 ? 'Q2' : m === 7 ? 'Q3' : 'Q4'
    out.inbox_leave_usage = await bulk({
      category: 'LEAVE',
      priority: m === 10 ? 'URGENT' : 'REGULAR',
      title: q(m === 10 ? `Use your ${y} annual leave before the year ends` : `You have not taken any annual leave in ${y}`),
      message: q(
        `Our records show no annual leave taken or booked for you this year. Rest is part of doing your best work: talk to your head of unit and apply for your leave in the staff portal${m === 10 ? ' before the year runs out' : ''}.`,
      ),
      link: '/portal/leave',
      linkLabel: 'Apply for leave',
      dedupe: `CONCAT('leave-use:', s.staff_no, ':${y}-${quarter}')`,
      where: `NOT EXISTS (SELECT 1 FROM leave_dump l WHERE l.staff_no = s.staff_no AND YEAR(l.start_date) = ? AND l.status IN ('GRANTED', 'ENDED', 'HR-PENDING', 'HEAD-PENDING', 'STAFF-PENDING'))`,
      params: [y],
      only,
    })
  }

  // Counselling services (February).
  if (m === 2)
    out.inbox_counselling = await bulk({
      category: 'REMINDER',
      priority: 'REGULAR',
      title: q('Free and confidential counselling is available to you'),
      message: q(
        'As a member of staff you are entitled to free, confidential counselling for work or personal matters, from the counselling team of the Directorate of Human Resource. Only the counsellors see your request.',
      ),
      link: '/portal/support/counselling',
      linkLabel: 'Talk to a counsellor',
      dedupe: `CONCAT('counselling:', s.staff_no, ':${y}')`,
      where: '1 = 1',
      only,
    })

  // Yearly staff appraisal (November).
  if (m === 11)
    out.inbox_appraisal = await bulk({
      category: 'APPRAISAL',
      priority: 'IMPORTANT',
      title: q(`The ${y} staff appraisal is open`),
      message: q(
        `It is time for the yearly staff appraisal. Complete your self-appraisal in the staff portal and agree your targets with your supervisor before the end of the year.`,
      ),
      link: '/portal/appraisal',
      linkLabel: 'Go to my appraisal',
      dedupe: `CONCAT('appraisal:', s.staff_no, ':${y}')`,
      where: '1 = 1',
      only,
    })

  // Years to the next rank, in the month of the appointment anniversary.
  const since = "NULLIF(COALESCE(cp.appoint_date, s.appoint_date), '0000-00-00')"
  const due = `DATE_ADD(${since}, INTERVAL j.rank_years YEAR)`
  out.inbox_next_rank = await bulk({
    category: 'REMINDER',
    priority: 'IMPORTANT',
    title: `IF(${due} <= CURDATE(), CONCAT('You are due for promotion', IF(nx.title IS NULL, '', CONCAT(' to ', nx.title))), CONCAT(TIMESTAMPDIFF(YEAR, CURDATE(), ${due}) + 1, ' year(s) to your next rank', IF(nx.title IS NULL, '', CONCAT(': ', nx.title))))`,
    message: `IF(${due} <= CURDATE(),
      CONCAT('You have served ', j.rank_years, ' years as ', j.title, ' since ', DATE_FORMAT(${since}, '%e %M %Y'), ', the years needed for your next rank', IF(nx.title IS NULL, '', CONCAT(' (', nx.title, ')')), '. Speak to your head of unit and apply in the staff portal when you are ready.'),
      CONCAT('You have been ', j.title, ' since ', DATE_FORMAT(${since}, '%e %M %Y'), '. Your next rank', IF(nx.title IS NULL, '', CONCAT(', ', nx.title, ',')), ' is due on ', DATE_FORMAT(${due}, '%e %M %Y'), '. Keep your records, publications and achievements up to date.'))`,
    link: '/portal/promotion',
    linkLabel: 'See promotion',
    dedupe: `CONCAT('rank:', s.staff_no, ':${y}')`,
    from: PLACED,
    where: `j.rank_years > 0 AND ${since} IS NOT NULL AND MONTH(${since}) = ? AND ${due} >= CURDATE() - INTERVAL 5 YEAR`,
    params: [m],
    only,
  })

  // Appointment confirmation: yearly on the anniversary while pending; monthly in the last three months.
  const confirm = "NULLIF(COALESCE(cp.confirm_date, s.confirm_date), '0000-00-00')"
  const appointed = "NULLIF(COALESCE(cp.appoint_date, s.appoint_date, s.first_appoint_date), '0000-00-00')"
  out.inbox_confirmation_yearly = await bulk({
    category: 'REMINDER',
    priority: 'IMPORTANT',
    title: `CONCAT('Your appointment is due for confirmation on ', DATE_FORMAT(${confirm}, '%e %M %Y'))`,
    message: `CONCAT('Your appointment is due to be confirmed on ', DATE_FORMAT(${confirm}, '%e %M %Y'), '. Keep your appraisals, records and documents up to date, and speak to your head of unit or the Directorate of Human Resource if you have questions.')`,
    link: '/portal/profile',
    linkLabel: 'Check my records',
    dedupe: `CONCAT('confirm-y:', s.staff_no, ':${y}')`,
    from: PLACED,
    where: `${confirm} > CURDATE() + INTERVAL 3 MONTH AND ${appointed} IS NOT NULL AND MONTH(${appointed}) = ?`,
    params: [m],
    only,
  })
  out.inbox_confirmation_countdown = await bulk({
    category: 'REMINDER',
    priority: 'URGENT',
    title: `CONCAT('Appointment confirmation in ', GREATEST(1, CEIL(DATEDIFF(${confirm}, CURDATE()) / 30)), ' month(s)')`,
    message: `CONCAT('Your appointment is due for confirmation on ', DATE_FORMAT(${confirm}, '%e %M %Y'), ' (', DATEDIFF(${confirm}, CURDATE()), ' days from today). Make sure your appraisals and documents are complete, and follow up with your head of unit.')`,
    link: '/portal/profile',
    linkLabel: 'Check my records',
    dedupe: `CONCAT('confirm-m:', s.staff_no, ':', DATE_FORMAT(CURDATE(), '%Y-%m'))`,
    from: PLACED,
    where: `${confirm} BETWEEN CURDATE() AND CURDATE() + INTERVAL 3 MONTH`,
    only,
  })
  return out
}

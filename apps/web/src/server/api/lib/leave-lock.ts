// The leave lock (staff.flag_leave_lock), kept as the legacy portal kept it:
// switched on when a leave application is made (and, for the reliever, when
// the head names them), so the staff member cannot pile up applications; and
// switched off again once nothing holds it.
//
// What holds the lock:
//   · as applicant — an application waiting at HR (HR-PENDING) or granted
//     leave not yet ended (GRANTED);
//   · as applicant — an application still waiting at the head or the staff
//     member (HEAD-PENDING, STAFF-PENDING), but only until the end of the year
//     it was made in: on 31 December it no longer holds the lock;
//   · as reliever — leave they relieve that is HR-PENDING or GRANTED.
// So the lock goes off when the leave ends (or is withdrawn, rejected or
// cancelled), and on 31 December for applications the head never decided.
//
// The leave status (staff.flag_leave: 1 on leave, 2 relieving a colleague) is
// released the same way once the leave behind it has ended: 1 is held by the
// staff member's granted leave, 2 by granted (or HR-pending) leave they relieve.
import type { PoolConnection } from 'mysql2/promise'
import { exec } from './db'

/** A day for the rules: today, or a given YYYY-MM-DD (tests, catching up). */
const day = (on?: string) => {
  if (on === undefined) return 'CURDATE()'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new Error(`Not a date: ${on}`)
  return `DATE('${on}')`
}

/** The applications (alias `l`) that hold the applicant's lock, on the given date (default today). */
export function applicantLockSql(l = 'l', on?: string) {
  const today = day(on)
  return `(${l}.status IN ('HR-PENDING', 'GRANTED')
    OR (${l}.status IN ('STAFF-PENDING', 'HEAD-PENDING') AND YEAR(${l}.applied_date) = YEAR(${today}) AND DATE_FORMAT(${today}, '%m-%d') <> '12-31'))`
}

/** The applications (alias `l`) that hold a reliever's lock. */
export const relieverLockSql = (l = 'l') => `${l}.status IN ('HR-PENDING', 'GRANTED')`

const holdsSql = (staff: string, on?: string) =>
  `(EXISTS (SELECT 1 FROM leave_dump l WHERE l.staff_no = ${staff} AND ${applicantLockSql('l', on)})
     OR EXISTS (SELECT 1 FROM leave_dump r WHERE r.relieved_by = ${staff} AND ${relieverLockSql('r')}))`

/**
 * Sets each staff member's lock to what their applications call for, after an
 * application is made or changes state (applicant and reliever alike).
 */
export async function syncLeaveLocks(staffNos: Array<number | null | undefined>, conn?: PoolConnection, on?: string) {
  const list = [...new Set(staffNos.filter((n): n is number => Number(n) > 0).map(Number))]
  if (!list.length) return
  const marks = list.map(() => '?').join(', ')
  await exec(`UPDATE staff s SET s.flag_leave_lock = IF(${holdsSql('s.staff_no', on)}, 1, 0) WHERE s.staff_no IN (${marks})`, list, conn)
}

/**
 * The daily sweep: switches off every lock that nothing holds any more — leave
 * that has ended, and (from 31 December) applications the head never decided.
 * It only ever switches locks off. Returns how many were released.
 */
export async function releaseLeaveLocks(on?: string) {
  const r = await exec(`UPDATE staff s SET s.flag_leave_lock = 0 WHERE s.flag_leave_lock = 1 AND NOT ${holdsSql('s.staff_no', on)}`)
  return r.affectedRows
}

/** Leave (alias `l`) that keeps flag_leave = 1 on the applicant: granted and not yet ended. */
export const onLeaveSql = (l = 'l') => `${l}.status = 'GRANTED'`

/**
 * The daily sweep for staff.flag_leave: "on leave" (1) and "relieving" (2)
 * come off once the leave behind them has ended. Only ever switches off.
 */
export async function releaseLeaveFlags() {
  const away = await exec(
    `UPDATE staff s SET s.flag_leave = 0
      WHERE s.flag_leave = 1 AND NOT EXISTS (SELECT 1 FROM leave_dump l WHERE l.staff_no = s.staff_no AND ${onLeaveSql('l')})`,
  )
  const relieving = await exec(
    `UPDATE staff s SET s.flag_leave = 0
      WHERE s.flag_leave = 2 AND NOT EXISTS (SELECT 1 FROM leave_dump r WHERE r.relieved_by = s.staff_no AND ${relieverLockSql('r')})`,
  )
  return { onLeave: away.affectedRows, relieving: relieving.affectedRows }
}

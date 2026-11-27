// Admin password lock-out, counted per account AND IP, so someone who only
// knows an HR officer's email can't lock them out from their own computer.
//   - 5 wrong passwords from one IP in 15 minutes: that IP is locked out of
//     that account for 15 minutes.
//   - 25 wrong passwords across all IPs in 15 minutes (a distributed guess):
//     the whole account is locked for 15 minutes (hrms_users.locked_until).
// A correct password clears that IP's count; an administrator's password
// reset clears everything.
import { exec, one } from './db'

export const LOCK_MINUTES = 15
const IP_MAX = 5
const ACCOUNT_MAX = 25

/** Whether this IP (or the whole account) is locked out of password sign-in. */
export async function loginLocked(userId: number, ip: string): Promise<boolean> {
  const row = await one<{ ipLocked: number; accountLocked: number }>(
    `SELECT COALESCE((SELECT f.locked_until > NOW() FROM hrms_login_failures f WHERE f.user_id = u.id AND f.ip = ?), 0) AS ip_locked,
            COALESCE(u.locked_until > NOW(), 0) AS account_locked
       FROM hrms_users u WHERE u.id = ?`,
    [ip, userId],
  )
  return Boolean(Number(row?.ipLocked) || Number(row?.accountLocked))
}

/** Counts a wrong password; locks the IP, or the account, once over the limit. */
export async function recordLoginFailure(userId: number, ip: string) {
  // A window that has ended (and isn't locked) starts again at 1.
  await exec(
    `INSERT INTO hrms_login_failures (user_id, ip, attempts, first_at) VALUES (?, ?, 1, NOW())
     ON DUPLICATE KEY UPDATE
       attempts = IF(first_at < NOW() - INTERVAL ? MINUTE AND COALESCE(locked_until <= NOW(), 1), 1, attempts + 1),
       first_at = IF(attempts = 1, NOW(), first_at),
       locked_until = IF(attempts >= ?, NOW() + INTERVAL ? MINUTE, IF(attempts = 1, NULL, locked_until))`,
    // MySQL applies these assignments left to right, so first_at and
    // locked_until see the new attempts value.
    [userId, ip, LOCK_MINUTES, IP_MAX, LOCK_MINUTES],
  )
  const recent = await one<{ n: number }>(
    'SELECT COALESCE(SUM(attempts), 0) AS n FROM hrms_login_failures WHERE user_id = ? AND first_at > NOW() - INTERVAL ? MINUTE',
    [userId, LOCK_MINUTES],
  )
  if (Number(recent?.n ?? 0) >= ACCOUNT_MAX) {
    await exec('UPDATE hrms_users SET locked_until = NOW() + INTERVAL ? MINUTE WHERE id = ?', [LOCK_MINUTES, userId])
  }
}

/** A correct password from this IP. */
export async function clearLoginFailures(userId: number, ip: string) {
  await exec('DELETE FROM hrms_login_failures WHERE user_id = ? AND ip = ?', [userId, ip])
}

/** An administrator reset the password: every IP and the account are unlocked. */
export async function resetLoginLocks(userId: number) {
  await exec('DELETE FROM hrms_login_failures WHERE user_id = ?', [userId])
  await exec('UPDATE hrms_users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?', [userId])
}

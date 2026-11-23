import { timingSafeEqual } from 'node:crypto'
import type { PoolConnection } from 'mysql2/promise'
import { exec, one, withTransaction } from './db'
import { ACTIVE_IN } from './hr'
import { normalizeEmail, normalizePhone } from './messaging'
import type { RecoveryStore, RecoveryStaff } from './email-recovery'

type Row = {
  challengeHash: string
  staffNo: number
  email: string
  phone: string
  browserHash: string
  codeHash: string | null
  stage: string
  attempts: number
  expiresAtMs: number
}
async function staffRecord(staffNo: number, conn: PoolConnection): Promise<RecoveryStaff | null> {
  const staff = await one<{ staffNo: number; email: string | null; phone: string | null }>(
    `SELECT staff_no, LOWER(TRIM(ucc_mail)) AS email, phone FROM staff
    WHERE staff_no = ? AND staff_status IN ${ACTIVE_IN} AND COALESCE(flag_delete,0) = 0 AND staff_no > 0 FOR UPDATE`,
    [staffNo],
    conn,
  )
  const phone = normalizePhone(staff?.phone)
  return staff?.email && phone ? { staffNo: staff.staffNo, email: staff.email, phone } : null
}
async function locked(field: 'challenge_hash' | 'grant_hash', hash: string, binding: string, conn: PoolConnection) {
  const snapshot = await one<{ staffNo: number }>(
    `SELECT staff_no FROM hrms_email_recovery WHERE ${field} = ? AND browser_hash = ?`,
    [hash, binding],
    conn,
  )
  if (!snapshot) return null
  // All recovery transactions lock staff first, then recovery rows (also during resend).
  const staff = await staffRecord(snapshot.staffNo, conn)
  const row = await one<Row>(
    `SELECT * FROM hrms_email_recovery WHERE ${field} = ? AND browser_hash = ? FOR UPDATE`,
    [hash, binding],
    conn,
  )
  if (!row) return null
  if (!staff || row.email !== staff.email || row.phone !== staff.phone) {
    await exec(
      "UPDATE hrms_email_recovery SET stage='consumed',code_hash=NULL,grant_hash=NULL WHERE challenge_hash=?",
      [row.challengeHash],
      conn,
    )
    return null
  }
  return row
}
const equalHash = (a: string | null, b: string) =>
  Boolean(
    a &&
    /^[a-f0-9]{64}$/.test(a) &&
    /^[a-f0-9]{64}$/.test(b) &&
    timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')),
  )
export const emailRecoveryStore: RecoveryStore = {
  async checkIdentity(identity, now, ip) {
    return withTransaction(async (conn) => {
      // Lock the staff row first: counters are shared across browsers and PM2 workers.
      const staff = await one<{ email: string | null; phone: string | null }>(
        `SELECT LOWER(TRIM(ucc_mail)) AS email,phone FROM staff
         WHERE staff_no=? AND staff_status IN ${ACTIVE_IN} AND COALESCE(flag_delete,0)=0 FOR UPDATE`,
        [identity.staffNo],
        conn,
      )
      if (staff?.email && staff.email === identity.email) return { matched: true }
      let attempts = 0
      let windowStart = now
      if (staff) {
        const prior = await one<{ attempts: number; windowStartMs: number }>(
          'SELECT attempts,window_start_ms FROM hrms_email_recovery_failures WHERE staff_no=? FOR UPDATE',
          [identity.staffNo],
          conn,
        )
        if (prior && now - Number(prior.windowStartMs) < 900000) {
          attempts = prior.attempts
          windowStart = Number(prior.windowStartMs)
        }
        attempts++
        await exec(
          `INSERT INTO hrms_email_recovery_failures (staff_no,attempts,window_start_ms) VALUES (?,?,?)
           ON DUPLICATE KEY UPDATE attempts=VALUES(attempts),window_start_ms=VALUES(window_start_ms)`,
          [identity.staffNo, attempts, windowStart],
          conn,
        )
      }
      await exec(
        `INSERT INTO hrms_audit_logs (action,entity,entity_id,summary,ip) VALUES ('warning','email_recovery',?,?,?)`,
        [
          identity.staffNo,
          `Password recovery rejected for staff number ${identity.staffNo}: institutional email did not match.${staff ? ` Attempt ${attempts} in 15 minutes.` : ''}${attempts === 5 ? ' Security alert triggered for HR registered contacts.' : ''}`,
          ip?.slice(0, 64) ?? null,
        ],
        conn,
      )
      return {
        matched: false,
        ...(staff && attempts === 5
          ? {
              alert: {
                staffNo: identity.staffNo,
                email: normalizeEmail(staff.email),
                phone: normalizePhone(staff.phone),
                key: `email-recovery-alert:${identity.staffNo}:${windowStart}`,
              },
            }
          : {}),
      }
    })
  },
  async reserve(input) {
    await exec('DELETE FROM hrms_email_recovery WHERE expires_at_ms < ? LIMIT 1000', [input.now - 86400000])
    return withTransaction(async (conn) => {
      const staff = await staffRecord(input.staffNo, conn)
      if (!staff || staff.email !== input.email) return null
      const recent = await one<{ n: number; latest: number | null }>(
        'SELECT COUNT(*) AS n,MAX(created_at_ms) AS latest FROM hrms_email_recovery WHERE staff_no=? AND created_at_ms > ?',
        [staff.staffNo, input.now - 900000],
        conn,
      )
      if (Number(recent?.n) >= 3 || (recent?.latest && input.now - Number(recent.latest) < 60000)) return null
      await exec(
        "UPDATE hrms_email_recovery SET stage='consumed',code_hash=NULL,grant_hash=NULL WHERE staff_no=? AND stage IN ('pending','sent','verified')",
        [staff.staffNo],
        conn,
      )
      await exec(
        `INSERT INTO hrms_email_recovery (challenge_hash,staff_no,email,phone,browser_hash,code_hash,created_at_ms,expires_at_ms)
        VALUES (?,?,?,?,?,?,?,?)`,
        [
          input.challengeHash,
          staff.staffNo,
          staff.email,
          staff.phone,
          input.browserHash,
          input.codeHash,
          input.now,
          input.now + 600000,
        ],
        conn,
      )
      return staff
    })
  },
  async delivered(hash, sent) {
    await exec(
      "UPDATE hrms_email_recovery SET stage=?, code_hash=IF(?,code_hash,NULL) WHERE challenge_hash=? AND stage='pending'",
      [sent ? 'sent' : 'failed', sent, hash],
    )
  },
  async verify(hash, binding, codeHash, grantHash, now) {
    return withTransaction(async (conn) => {
      const row = await locked('challenge_hash', hash, binding, conn)
      if (!row || row.stage !== 'sent' || row.expiresAtMs <= now || row.attempts >= 5) return null
      if (!equalHash(row.codeHash, codeHash)) {
        // Return instead of throwing: commit the failed attempt even when verification fails.
        await exec(
          "UPDATE hrms_email_recovery SET attempts=attempts+1,stage=IF(attempts>=5,'failed',stage),code_hash=IF(attempts>=5,NULL,code_hash) WHERE challenge_hash=?",
          [hash],
          conn,
        )
        return null
      }
      await exec(
        "UPDATE hrms_email_recovery SET stage='verified',code_hash=NULL,grant_hash=?,expires_at_ms=? WHERE challenge_hash=?",
        [grantHash, now + 300000, hash],
        conn,
      )
      return { staffNo: row.staffNo, email: row.email }
    })
  },
  async consume(grant, binding, now) {
    return withTransaction(async (conn) => {
      const row = await locked('grant_hash', grant, binding, conn)
      if (!row || row.stage !== 'verified' || row.expiresAtMs <= now) return null
      await exec(
        "UPDATE hrms_email_recovery SET stage='consumed',grant_hash=NULL,code_hash=NULL WHERE challenge_hash=?",
        [row.challengeHash],
        conn,
      )
      return { staffNo: row.staffNo, email: row.email }
    })
  },
}

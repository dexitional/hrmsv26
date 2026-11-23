import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { AppError } from './errors'

export type RecoveryIdentity = { staffNo: number; email: string }
export type RecoveryStaff = RecoveryIdentity & { phone: string }
export type RecoveryAlert = { staffNo: number; email: string | null; phone: string | null; key: string }
export type RecoveryReservation = RecoveryIdentity & {
  challengeHash: string
  browserHash: string
  codeHash: string
  now: number
}
export interface RecoveryStore {
  checkIdentity(
    identity: RecoveryIdentity,
    now: number,
    ip?: string,
  ): Promise<{ matched: boolean; alert?: RecoveryAlert }>
  reserve(input: RecoveryReservation): Promise<RecoveryStaff | null>
  delivered(challengeHash: string, sent: boolean): Promise<void>
  verify(
    challengeHash: string,
    browserHash: string,
    codeHash: string,
    grantHash: string,
    now: number,
  ): Promise<RecoveryIdentity | null>
  consume(grantHash: string, browserHash: string, now: number): Promise<RecoveryIdentity | null>
}
export const recoveryHash = (value: string) => createHash('sha256').update(value).digest('hex')
const WRONG = 'That recovery code is incorrect, expired or already used. Request a fresh code if needed.'
const GENERIC =
  'If these details match an active staff record, a six-digit code will arrive on the registered phone. It expires in 10 minutes.'

export function emailRecoveryService(deps: {
  store: RecoveryStore
  enabled: () => boolean
  domain: () => string
  sendCode: (staff: RecoveryStaff, code: string, key: string) => Promise<boolean>
  sendAlert: (alert: RecoveryAlert) => Promise<void>
  changePassword: (email: string, password: string) => Promise<void>
  secret?: () => string | undefined
  now?: () => number
}) {
  const now = deps.now ?? Date.now
  const secret = deps.secret ?? (() => process.env.SESSION_SECRET)
  function ready() {
    if (!deps.enabled() || !secret() || secret()!.length < 32)
      throw new AppError('Institutional email password recovery is not available yet. Please contact IT support.', 503)
  }
  function browser(value: string) {
    if (!/^[a-f0-9]{64}$/.test(value))
      throw new AppError('Your recovery session expired. Start again in this browser.', 401)
    return recoveryHash(value)
  }
  const codeHash = (challenge: string, code: string) =>
    createHmac('sha256', secret()!).update(`institutional-email-recovery:${challenge}:${code}`).digest('hex')
  return {
    async request(identity: RecoveryIdentity, binding: string, ip?: string) {
      ready()
      const browserHash = browser(binding)
      const challenge = randomBytes(32).toString('hex')
      const response = { challenge, message: GENERIC, expiresIn: 600, retryAfter: 60 }
      const email = identity.email.trim().toLowerCase()
      const check = await deps.store.checkIdentity({ ...identity, email }, now(), ip)
      if (!check.matched) {
        if (check.alert) await deps.sendAlert(check.alert)
        throw new AppError(
          'The institutional email does not match the staff number on our HR records. Check both details and try again. No code has been sent.',
          422,
        )
      }
      if (email.split('@')[1] !== deps.domain()) return response
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      const staff = await deps.store.reserve({
        ...identity,
        email,
        challengeHash: recoveryHash(challenge),
        browserHash,
        codeHash: codeHash(challenge, code),
        now: now(),
      })
      if (!staff) return response
      let sent = false
      try {
        sent = await deps.sendCode(staff, code, recoveryHash(challenge))
      } catch {
        /* never log SMS payloads */
      }
      await deps.store.delivered(recoveryHash(challenge), sent)
      return response
    },
    async verify(challenge: string, code: string, binding: string) {
      ready()
      const browserHash = browser(binding)
      if (!/^[a-f0-9]{64}$/.test(challenge) || !/^\d{6}$/.test(code)) throw new AppError(WRONG, 401)
      const grant = randomBytes(32).toString('hex')
      const staff = await deps.store.verify(
        recoveryHash(challenge),
        browserHash,
        codeHash(challenge, code),
        recoveryHash(grant),
        now(),
      )
      if (!staff) throw new AppError(WRONG, 401)
      return { verified: true as const, grant, email: staff.email, expiresAt: new Date(now() + 300000).toISOString() }
    },
    async complete(grant: string, password: string, binding: string) {
      ready()
      const browserHash = browser(binding)
      if (!/^[a-f0-9]{64}$/.test(grant)) throw new AppError('Verify a fresh recovery code first.', 401)
      // Only hashes and recovery metadata are stored. Claim once, before calling Google.
      const staff = await deps.store.consume(recoveryHash(grant), browserHash, now())
      if (!staff) throw new AppError('Your verified recovery session expired or was used. Request a fresh code.', 401)
      if (password.toLowerCase() === staff.email || password.toLowerCase() === staff.email.split('@')[0])
        throw new AppError(
          'Choose a password different from your email or username. Start again with a fresh code.',
          422,
        )
      await deps.changePassword(staff.email, password)
      return { staffNo: staff.staffNo, email: staff.email }
    },
  }
}

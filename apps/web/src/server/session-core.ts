// DB/JWT-touching session implementation (server only).
import { sign, verify } from 'hono/jwt'
import { getPool } from '@hrms/db'
import type { UserRole } from '@hrms/db'
import type { RowDataPacket } from 'mysql2'
import { SESSION_TTL_SECONDS } from './session'

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters.')
  return secret
}

// Admin and staff portal tokens are signed with the same secret, so each says
// what it is (`kind`) and the admin only accepts its own. `sv` is the
// account's session_version when the token was issued; bumping it
// (endAllSessions) ends every older session.
export async function signSessionToken(userId: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const [[row]] = await getPool().query<Array<RowDataPacket>>('SELECT session_version FROM hrms_users WHERE id = ?', [userId])
  const sv = Number(row?.session_version ?? 0)
  return sign({ sub: userId, kind: 'admin', sv, iat: now, exp: now + SESSION_TTL_SECONDS }, sessionSecret(), 'HS256')
}

export async function readSessionToken(token: string | undefined): Promise<{ id: number; version: number } | null> {
  if (!token) return null
  try {
    const payload = await verify(token, sessionSecret(), 'HS256')
    // Staff portal tokens (kind 'staff') name a staff number, not an account:
    // never an admin session. Tokens from before `kind` existed are admin
    // tokens (staff tokens have always carried their kind) and version 0.
    if (payload.kind !== undefined && payload.kind !== 'admin') return null
    const id = Number(payload.sub)
    const version = payload.sv === undefined ? 0 : Number(payload.sv)
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(version) || version < 0) return null
    return { id, version }
  } catch {
    return null
  }
}

/** Signed-in account for a session cookie, or null (bad token, inactive account, or signed out everywhere). */
export async function sessionUserFromToken(token: string | undefined): Promise<SessionUser | null> {
  const session = await readSessionToken(token)
  return session ? getSessionUser(session.id, session.version) : null
}

/** Ends every session of the account (theirs included) on all devices. */
export async function endAllSessions(userId: number) {
  await getPool().query('UPDATE hrms_users SET session_version = session_version + 1 WHERE id = ?', [userId])
}

export interface SessionUser {
  id: number
  fullName: string
  email: string
  role: UserRole
  staffNo: number | null
  avatarUrl: string | null
  hasPassword: boolean
}

/** `version`: the session's session_version; a mismatch means it was signed out everywhere. */
export async function getSessionUser(id: number, version?: number): Promise<SessionUser | null> {
  const [rows] = await getPool().query<Array<RowDataPacket>>(
    `SELECT id, full_name, email, role, staff_no, avatar_url, password_hash IS NOT NULL AS has_password, session_version
       FROM hrms_users WHERE id = ? AND is_active = 1`,
    [id],
  )
  const row = rows[0]
  if (!row) return null
  if (version !== undefined && Number(row.session_version) !== version) return null
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    staffNo: row.staff_no ?? null,
    avatarUrl: row.avatar_url ?? null,
    hasPassword: Boolean(row.has_password),
  }
}

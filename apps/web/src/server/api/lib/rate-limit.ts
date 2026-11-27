import type { Context, Next } from 'hono'
import { AppError } from './errors'

// Small in-memory fixed-window limiter for the public endpoints (form
// submissions, uploads, tracking, sign-in). Per process; enough to blunt
// scripted abuse of a single server.
const hits = new Map<string, { count: number; resetAt: number }>()

/**
 * The visitor's IP, for rate limits, lock-outs and the audit trail. Only
 * headers our own proxy sets are trusted: nginx overwrites X-Real-IP with the
 * connecting address and appends that address to X-Forwarded-For, so the
 * first X-Forwarded-For entry and CF-Connecting-IP are whatever the client
 * typed. Set TRUST_CLOUDFLARE=true only when nginx accepts connections from
 * Cloudflare alone (otherwise anyone can send that header).
 */
export function clientIp(c: Context): string {
  if (process.env.TRUST_CLOUDFLARE === 'true') {
    const cf = c.req.header('cf-connecting-ip')?.trim()
    if (cf) return cf.slice(0, 64)
  }
  const real = c.req.header('x-real-ip')?.trim()
  if (real) return real.slice(0, 64)
  const last = c.req.header('x-forwarded-for')?.split(',').pop()?.trim()
  return (last || 'local').slice(0, 64)
}

export function rateLimit(name: string, max: number, windowSeconds: number, identity?: (c: Context) => string) {
  return async (c: Context, next: Next) => {
    const now = Date.now()
    const key = `${name}:${identity ? identity(c) : clientIp(c)}`
    const entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    } else if (++entry.count > max) {
      throw new AppError('Too many requests. Please wait a moment and try again.', 429)
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k)
    await next()
  }
}

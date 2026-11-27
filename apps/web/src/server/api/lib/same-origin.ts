import type { Context, Next } from 'hono'
import { AppError } from './errors'

// Cross-site request forgery guard for every state-changing API call.
// SameSite=Lax cookies already stop other websites, but every *.ucc.edu.gh
// site counts as "same-site", so a flaw on any of them could post here as a
// signed-in user. Browsers say where a request comes from (Sec-Fetch-Site,
// Origin); only this site's own pages may change anything. Requests without
// those headers (server-side rendering, scripts, tests) carry no browser
// cookies by accident, so they pass.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function ownHosts(c: Context): Set<string> {
  const hosts = new Set<string>([new URL(c.req.url).host.toLowerCase()])
  const host = c.req.header('host')
  if (host) hosts.add(host.toLowerCase())
  try {
    if (process.env.APP_URL) hosts.add(new URL(process.env.APP_URL).host.toLowerCase())
  } catch {
    // An invalid APP_URL is reported where it is used.
  }
  return hosts
}

export async function sameOriginOnly(c: Context, next: Next) {
  if (SAFE_METHODS.has(c.req.method)) return next()
  const site = c.req.header('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new AppError('This request came from another website and was blocked.', 403)
  }
  const origin = c.req.header('origin')
  if (origin) {
    let host: string | null = null
    try {
      host = new URL(origin).host.toLowerCase()
    } catch {
      host = null // "null" origins (sandboxed frames, privacy redirects)
    }
    if (!host || !ownHosts(c).has(host)) throw new AppError('This request came from another website and was blocked.', 403)
  }
  await next()
}

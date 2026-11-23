import { CookieJar } from 'tough-cookie'
import { DomUtils, parseDocument } from 'htmlparser2'
import { AppError } from './errors'

const ORIGIN = 'https://selfservice.ucc.edu.gh'
const REALM = '/realms/ucc.edu.gh'
const RESET_PATH = `${REALM}/login-actions/reset-credentials`
const MAX_HTML_BYTES = 512 * 1024
const UNCONFIRMED =
  'We could not confirm the reset request. Check your inbox before trying again, or open UCC self-service.'

/** The email comes from the authenticated staff record, never a submitted username. */
export function wirelessEmail(value: string | null | undefined) {
  const email = value?.trim().toLowerCase()
  if (!email || !/^[^\s@]+@ucc\.edu\.gh$/.test(email)) {
    throw new AppError(
      'Your staff record needs a valid institutional email ending in @ucc.edu.gh. Ask HR to update it before resetting your wireless password.',
      422,
    )
  }
  return email
}

function trustedUrl(value: string, base = ORIGIN) {
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    throw new AppError('UCC self-service returned an invalid reset address. Open self-service to continue.', 502)
  }
  if (url.origin !== ORIGIN || url.username || url.password || !url.pathname.startsWith(`${REALM}/`)) {
    throw new AppError('The self-service reset flow has changed. Please open UCC self-service to continue.', 502)
  }
  return url
}

/** Extract a balanced object literal without executing the site's JavaScript. */
function objectLiteral(source: string, start: number) {
  let depth = 0
  let quote = ''
  for (let i = start; i < source.length; i++) {
    const char = source[i]
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = ''
    } else if (char === '"' || char === "'" || char === '`') quote = char
    else if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      if (end < 0) return ''
      i = end + 1
    } else if (char === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i + 2)
      if (end < 0) return ''
      i = end
    } else if (char === '{') depth++
    else if (char === '}' && --depth === 0) return source.slice(start, i + 1)
  }
  return ''
}

function stringField(source: string, key: string) {
  const match = source.match(new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`))
  if (!match) return ''
  try {
    return JSON.parse(match[1]!) as string
  } catch {
    return ''
  }
}

function objectField(source: string, key: string) {
  const match = new RegExp(`"${key}"\\s*:\\s*\\{`).exec(source)
  return match ? objectLiteral(source, match.index + match[0].length - 1) : ''
}

function plainText(html: string) {
  // Drop markup and scripts; feedback is subsequently rendered as React text.
  const doc = parseDocument(html)
  for (const node of DomUtils.getElementsByTagName('script', doc.children)) DomUtils.removeElement(node)
  for (const node of DomUtils.getElementsByTagName('style', doc.children)) DomUtils.removeElement(node)
  return DomUtils.textContent(doc).replace(/\s+/g, ' ').trim().slice(0, 800)
}

function readPage(html: string) {
  const doc = parseDocument(html)
  const elements = DomUtils.findAll(() => true, doc.children)
  const form = elements.find((el) => el.name === 'form' && el.attribs.id === 'kc-reset-password-form')
  const inputs = form ? DomUtils.getElementsByTagName('input', form.children) : []
  const hidden = new URLSearchParams()
  for (const input of inputs) {
    if (
      input.attribs.type === 'hidden' &&
      input.attribs.name &&
      !/password/i.test(input.attribs.name) &&
      !('disabled' in input.attribs)
    ) {
      hidden.append(input.attribs.name, input.attribs.value ?? '')
    }
  }
  // UCC's Keycloakify theme renders the form from this context on the client.
  // Parse only string fields; never eval/vm the returned script.
  let context = ''
  for (const script of elements.filter((el) => el.name === 'script')) {
    const text = DomUtils.textContent(script)
    const match = /\b(?:const|let|var)\s+kcContext\s*=\s*\{/.exec(text)
    if (match) {
      context = objectLiteral(text, match.index + match[0].length - 1)
      break
    }
  }
  const pageId = stringField(context, 'pageId').replace(/\.ftl$/, '')
  const message = objectField(context, 'message')
  let type = stringField(message, 'type')
  let summary = plainText(stringField(message, 'summary'))
  const error = elements.find((el) => {
    const classes = (el.attribs.class ?? '').split(/\s+/)
    return (
      ['alert-error', 'alert-danger', 'pf-m-danger'].some((c) => classes.includes(c)) ||
      ['input-error-username', 'input-error-password', 'input-error-password-confirm'].includes(el.attribs.id ?? '')
    )
  })
  if (error && plainText(DomUtils.getOuterHTML(error))) {
    type = 'error'
    summary = plainText(DomUtils.getOuterHTML(error))
  } else if (!summary) {
    const success = elements.find((el) =>
      (el.attribs.class ?? '').split(/\s+/).some((c) => ['alert-success', 'pf-m-success'].includes(c)),
    )
    if (success) {
      type = 'success'
      summary = plainText(DomUtils.getOuterHTML(success))
    }
  }
  const challenge =
    elements.some(
      (el) =>
        /(?:^|\s)(?:g-recaptcha|h-captcha)(?:\s|$)/.test(el.attribs.class ?? '') ||
        /captcha/i.test(el.attribs.name ?? ''),
    ) || /"recaptchaRequired"\s*:\s*true/.test(context)
  const action =
    form && form.attribs.method?.toLowerCase() === 'post'
      ? (form.attribs.action ?? '')
      : pageId === 'login-reset-password'
        ? stringField(objectField(context, 'url'), 'loginAction')
        : ''
  return { action, hidden, challenge, type, summary }
}

async function htmlBody(response: Response, failure: string) {
  if (!response.headers.get('content-type')?.includes('text/html') || !response.body) throw new AppError(failure, 502)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let html = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_HTML_BYTES) {
        await reader.cancel()
        throw new AppError(failure, 502)
      }
      html += decoder.decode(value, { stream: true })
    }
    return html + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

/** A fresh cookie session for each reset-email request. */
function wirelessSession(fetcher: typeof fetch = fetch) {
  const jar = new CookieJar()
  const failure = UNCONFIRMED
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  async function send(start: URL, body?: URLSearchParams) {
    let url = trustedUrl(start.href)
    let payload = body
    let referer = start.href
    for (let hop = 0; hop < 8; hop++) {
      const headers = new Headers({ Accept: 'text/html', 'Accept-Language': 'en', 'Cache-Control': 'no-cache' })
      const cookie = jar.getCookieStringSync(url.href)
      if (cookie) headers.set('Cookie', cookie)
      if (payload) {
        // Never forward a POST, cookies or action tokens outside the pinned service.
        if (url.pathname !== RESET_PATH) throw new AppError(failure, 502)
        headers.set('Content-Type', 'application/x-www-form-urlencoded')
        headers.set('Origin', ORIGIN)
        headers.set('Referer', referer)
      }
      const response = await fetcher(url, {
        method: payload ? 'POST' : 'GET',
        body: payload?.toString(),
        headers,
        redirect: 'manual',
        signal: controller.signal,
      })
      for (const cookie of response.headers.getSetCookie()) jar.setCookieSync(cookie, url.href, { ignoreError: true })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location) throw new AppError(failure, 502)
        referer = url.href
        url = trustedUrl(location, url.href)
        if ([301, 302, 303].includes(response.status)) payload = undefined
        continue
      }
      if (response.status === 429) {
        await response.body?.cancel()
        throw new AppError(
          'UCC self-service is receiving too many reset requests. Please wait before trying again.',
          429,
        )
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw new AppError(failure, 502)
      }
      return { page: readPage(await htmlBody(response, failure)), url }
    }
    throw new AppError(
      'The self-service reset session could not be started. Please open UCC self-service to continue.',
      502,
    )
  }

  return {
    async send(start: URL, body?: URLSearchParams) {
      try {
        return await send(start, body)
      } catch (error) {
        if (error instanceof AppError) throw error
        throw new AppError(failure, controller.signal.aborted ? 504 : 502)
      }
    },
    close: () => clearTimeout(timer),
  }
}

/** One isolated cookie session per click. Only the reset email request is submitted. */
export async function requestWirelessPasswordReset(value: string | null | undefined, fetcher: typeof fetch = fetch) {
  const email = wirelessEmail(value)
  const session = wirelessSession(fetcher)
  const entry = new URL(`${REALM}/protocol/openid-connect/forgot-credentials`, ORIGIN)
  entry.search = new URLSearchParams({
    client_id: 'account',
    redirect_uri: `${ORIGIN}${REALM}/account/`,
    response_type: 'code',
    scope: 'openid',
  }).toString()

  try {
    const initial = await session.send(entry)
    if (initial.page.challenge)
      throw new AppError('UCC self-service requires additional verification. Open self-service to continue.', 409)
    if (!initial.page.action)
      throw new AppError('The self-service reset form is unavailable. Please open UCC self-service to continue.', 502)
    const action = trustedUrl(initial.page.action, initial.url.href)
    if (
      action.pathname !== RESET_PATH ||
      action.searchParams.get('client_id') !== 'account' ||
      !action.searchParams.get('session_code') ||
      !action.searchParams.get('execution') ||
      !action.searchParams.get('tab_id')
    ) {
      throw new AppError('The self-service reset session is incomplete. Please try again shortly.', 502)
    }
    initial.page.hidden.set('username', email)
    const { page } = await session.send(action, initial.page.hidden)
    if (page.challenge)
      throw new AppError('UCC self-service requires additional verification. Open self-service to continue.', 409)
    if (page.type === 'error' || page.type === 'warning') throw new AppError(page.summary || UNCONFIRMED, 422)
    if (page.type !== 'success' || !page.summary || page.action) throw new AppError(UNCONFIRMED, 502)
    return { requested: true as const, email, message: page.summary }
  } finally {
    session.close()
  }
}

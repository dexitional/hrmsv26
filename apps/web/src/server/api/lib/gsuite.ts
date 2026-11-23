import { readFileSync } from 'node:fs'
import { createPrivateKey } from 'node:crypto'
import { JWT } from 'google-auth-library'
import { AppError } from './errors'

export const GSUITE_SCOPE = 'https://www.googleapis.com/auth/admin.directory.user'
const DIRECTORY = 'https://admin.googleapis.com/admin/directory/v1/users/'
export type GsuiteConfig = { clientEmail: string; privateKey: string; delegatedAdmin: string; domain: string }
export const gsuiteDomain = () => (process.env.GSUITE_DOMAIN || 'ucc.edu.gh').trim().toLowerCase()

/** Server-side configuration only. The service-account JSON token_uri is never trusted. */
export function gsuiteConfig(): GsuiteConfig | null {
  if (process.env.GSUITE_PASSWORD_RESET_ENABLED !== 'true') return null
  try {
    let clientEmail = process.env.GSUITE_SERVICE_ACCOUNT_EMAIL ?? ''
    let privateKey = (process.env.GSUITE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n')
    if (process.env.GSUITE_CREDENTIALS_FILE) {
      const credentials = JSON.parse(readFileSync(process.env.GSUITE_CREDENTIALS_FILE, 'utf8'))
      if (credentials.type !== 'service_account') return null
      clientEmail = credentials.client_email
      privateKey = credentials.private_key
    }
    const domain = gsuiteDomain()
    const delegatedAdmin = (process.env.GSUITE_DELEGATED_ADMIN || '').trim().toLowerCase()
    if (
      !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ||
      !delegatedAdmin.endsWith(`@${domain}`) ||
      !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(clientEmail)
    )
      return null
    const key = createPrivateKey(privateKey)
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return null
    return { clientEmail, privateKey, delegatedAdmin, domain }
  } catch {
    return null
  }
}

async function accessToken(config: GsuiteConfig) {
  const auth = new JWT({
    email: config.clientEmail,
    key: config.privateKey,
    subject: config.delegatedAdmin,
    scopes: [GSUITE_SCOPE],
    transporterOptions: { timeout: 15000, retry: false },
  })
  const result = await auth.authorize()
  if (!result.access_token) throw new Error('No access token')
  return result.access_token
}

/** Google validates its own password policy. No password write is retried automatically. */
export function gsuitePasswordChanger(
  config: () => GsuiteConfig | null = gsuiteConfig,
  token: (config: GsuiteConfig) => Promise<string> = accessToken,
  fetcher: typeof fetch = fetch,
) {
  return async (email: string, password: string) => {
    const settings = config()
    if (!settings)
      throw new AppError('Institutional email password recovery is not configured. Contact IT support.', 503)
    if (!email.endsWith(`@${settings.domain}`) || email === settings.delegatedAdmin)
      throw new AppError('This account requires assistance from IT support.', 403)
    let submitted = false
    try {
      const bearer = await token(settings)
      const headers = { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }
      const query = '?projection=full&fields=id,primaryEmail,isAdmin,isDelegatedAdmin,suspended,archived'
      const account = await fetcher(`${DIRECTORY}${encodeURIComponent(email)}${query}`, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
      if (!account.ok)
        throw new AppError('The institutional email account could not be checked. Contact IT support.', 502)
      const user = (await account.json()) as {
        id?: string
        primaryEmail?: string
        isAdmin?: boolean
        isDelegatedAdmin?: boolean
        suspended?: boolean
        archived?: boolean
      }
      if (
        !user.id ||
        user.primaryEmail?.toLowerCase() !== email ||
        user.isAdmin !== false ||
        user.isDelegatedAdmin !== false ||
        user.suspended !== false ||
        user.archived === true
      )
        throw new AppError('This email account needs assistance from IT support to reset its password.', 403)
      submitted = true
      const response = await fetcher(`${DIRECTORY}${encodeURIComponent(user.id)}?fields=id`, {
        method: 'PUT',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ password, changePasswordAtNextLogin: false }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 400)
          throw new AppError(
            'Google did not accept that password. Request a fresh code and choose another password that meets University requirements.',
            422,
          )
        throw new AppError(
          'The password change could not be confirmed. Try signing in to your institutional email before requesting another code.',
          502,
        )
      }
      const changed = (await response.json()) as { id?: string }
      if (changed.id !== user.id)
        throw new AppError(
          'The password change could not be confirmed. Try your new email password before starting again.',
          502,
        )
    } catch (error) {
      // OAuth/Gaxios errors can contain assertions, private keys or request bodies: never log them.
      if (error instanceof AppError) throw error
      throw new AppError(
        submitted
          ? 'The password change could not be confirmed. Try your new email password before requesting another code.'
          : 'The institutional email service is unavailable or needs configuration. Contact IT support.',
        502,
      )
    }
  }
}

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, CircleAlert, KeyRound, Loader2, MailCheck } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import { Button } from '#/components/ui/button'
import { Dialog, DialogContent } from '#/components/ui/dialog'

const SELF_SERVICE =
  'https://selfservice.ucc.edu.gh/realms/ucc.edu.gh/protocol/openid-connect/forgot-credentials?client_id=account&redirect_uri=https%3A%2F%2Fselfservice.ucc.edu.gh%2Frealms%2Fucc.edu.gh%2Faccount%2F&response_type=code&scope=openid'
type ResetResult = { requested: true; email: string; message: string }
export function ResetPasswordButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void
  disabled: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-left align-baseline font-semibold leading-snug text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60"
    >
      {children}
    </button>
  )
}

/** HRMS requests the email; staff finish the password change on UCC self-service. */
export function useWifiPasswordReset(institutionalEmail: string | null | undefined) {
  const [open, setOpen] = useState(false)
  const [instructions, setInstructions] = useState(false)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<ResetResult | null>(null)
  const [error, setError] = useState('')
  const [retryAt, setRetryAt] = useState(0)
  const [now, setNow] = useState(0)
  const inFlight = useRef(false)
  const email = institutionalEmail?.trim().toLowerCase() ?? ''
  const validEmail = /^[^\s@]+@ucc\.edu\.gh$/.test(email)
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000))

  useEffect(() => {
    if (!retryAt) return
    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (current >= retryAt) setRetryAt(0)
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])

  const send = async () => {
    if (inFlight.current || !validEmail || Date.now() < retryAt) return
    inFlight.current = true
    setPending(true)
    setError('')
    setResult(null)
    const started = Date.now()
    setNow(started)
    setRetryAt(started + 60_000)
    try {
      const response = await api.post<ResetResult>('/portal/wireless/password-reset', {})
      setResult(response)
      setInstructions(true)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return {
    request: () => setOpen(true),
    pending,
    dialog: (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-md motion-reduce:animate-none"
          title={
            <span className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              Reset wireless password
            </span>
          }
          description="A secure email link for your Eduroam & UCC Wi-Fi account."
        >
          <div className="space-y-5">
            <div className="rounded-2xl border border-pink-200 bg-pink-50/60 p-4">
              <p className="mb-1 text-xs font-semibold text-pink-800">Your institutional email</p>
              <p className="text-sm font-semibold break-all text-primary">
                {result?.email || email || 'No institutional email on your staff record'}
              </p>
            </div>
            {!validEmail && (
              <p
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
              >
                Your staff record needs a valid institutional email ending in @ucc.edu.gh. Ask HR to update it first.
              </p>
            )}
            {pending && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-3 rounded-xl bg-primary-soft p-4 text-sm text-primary"
              >
                <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin motion-reduce:animate-none" />
                Requesting your reset email…
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
              >
                <CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
                <p>{error}</p>
              </div>
            )}
            {instructions ? (
              <>
                <div role={result ? 'status' : undefined} className="space-y-2">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-primary">
                    <MailCheck aria-hidden="true" className="size-5 text-pink-600" />
                    {result ? 'Check your inbox' : 'Finish from your email'}
                  </h3>
                  {result && <p className="text-sm leading-6 text-slate-600">{result.message}</p>}
                </div>
                <ol className="space-y-4" aria-label="Finish your password reset">
                  {[
                    [
                      'Open your latest reset email',
                      'Look for the email from UCC self-service. Check your spam folder too.',
                    ],
                    [
                      'Click the reset link',
                      'The link opens the secure UCC self-service page, where you choose your new password.',
                    ],
                    [
                      'Reconnect to Wi-Fi',
                      'Update the saved wireless password on your phone, laptop and other devices.',
                    ],
                  ].map(([title, detail], index) => (
                    <li key={title} className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft font-mono text-base font-semibold text-primary"
                      >
                        {index + 1}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{title}</p>
                        <p className="mt-1 text-xs leading-6 text-slate-500">{detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-6 text-slate-500">
                  Use the latest email link promptly. If it has expired, request a fresh email below.
                </p>
                <div className="space-y-2">
                  <Button className="w-full" onClick={() => setOpen(false)}>
                    Got it
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full"
                    disabled={pending || !validEmail || remaining > 0}
                    onClick={() => void send()}
                  >
                    {remaining > 0 ? `Request another email in ${remaining}s` : 'Request another email'}
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <p className="text-sm leading-7 text-slate-600">
                  We’ll request a reset link for your institutional email. Click the link in that email to choose your
                  new password on UCC self-service.
                </p>
                <Button
                  className="w-full"
                  disabled={pending || !validEmail || remaining > 0}
                  onClick={() => void send()}
                >
                  {pending
                    ? 'Requesting email…'
                    : remaining > 0
                      ? `Try again in ${remaining}s`
                      : error
                        ? 'Try again'
                        : 'Send reset email'}
                </Button>
                <button
                  type="button"
                  className="w-full text-xs font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50"
                  disabled={pending}
                  onClick={() => {
                    setInstructions(true)
                    setError('')
                  }}
                >
                  Already have a reset email?
                </button>
              </div>
            )}
            <div className="space-y-2 border-t pt-4 text-xs leading-6 text-slate-500">
              <p>This resets your wireless password. Your institutional email password stays the same.</p>
              <a
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                href={SELF_SERVICE}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open UCC self-service <ArrowUpRight className="size-3" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    ),
  }
}

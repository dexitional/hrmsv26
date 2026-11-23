import { useEffect, useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import { recoveryIdentitySchema, recoveryPasswordSchema } from '#/lib/email-recovery'
import { Button } from '#/components/ui/button'
import { Dialog, DialogContent } from '#/components/ui/dialog'
import { Input, Label } from '#/components/ui/input'

type CodeRequest = { challenge: string; message: string; expiresIn: number; retryAfter: number }
type Verified = { grant: string; email: string; expiresAt: string }
export function EmailPasswordRecoveryDialog({
  open,
  onOpenChange,
  mode,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'portal' | 'admin'
}) {
  const id = useId()
  const [step, setStep] = useState<'details' | 'code' | 'password' | 'done'>('details')
  const [staffNo, setStaffNo] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [request, setRequest] = useState<CodeRequest | null>(null)
  const [verified, setVerified] = useState<Verified | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  const [now, setNow] = useState(0)
  const busy = useRef(false)
  const config = useQuery({
    queryKey: ['email-recovery-config'],
    queryFn: () => api.get<{ enabled: boolean; domain: string }>('/auth/recovery/config'),
    enabled: open,
    retry: false,
    staleTime: 30000,
  })
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000))
  useEffect(() => {
    if (!retryAt) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= retryAt) setRetryAt(0)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])
  useEffect(() => {
    if (!verified || step !== 'password') return
    const timer = window.setTimeout(
      () => {
        if (busy.current) return // The server enforces expiry when a submission is already in progress.
        setVerified(null)
        setPassword('')
        setConfirm('')
        setStep('details')
        setError('Your verified session expired. Request a fresh code to continue.')
      },
      Math.max(0, Date.parse(verified.expiresAt) - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [verified, step])
  function close(next: boolean) {
    if (busy.current) return
    if (!next) {
      setPassword('')
      setConfirm('')
      setCode('')
      setRequest(null)
      setVerified(null)
      setAcknowledged(false)
      setStep('details')
      setError('')
    }
    onOpenChange(next)
  }
  async function run(task: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await task()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  function sendCode() {
    if (Date.now() < retryAt) return
    const values = recoveryIdentitySchema.safeParse({ staffNo, email })
    if (!values.success) {
      setError(values.error.issues[0]?.message ?? 'Check your staff details.')
      return
    }
    void run(async () => {
      const start = Date.now()
      setNow(start)
      const result = await api.post<CodeRequest>('/auth/recovery/request', values.data)
      setRetryAt(start + result.retryAfter * 1000)
      setRequest(result)
      setCode('')
      setVerified(null)
      setStep('code')
    })
  }
  function verifyCode() {
    if (!request || !/^\d{6}$/.test(code)) return
    void run(async () => {
      const result = await api.post<Verified>('/auth/recovery/verify', { challenge: request.challenge, code })
      setCode('')
      setRequest(null)
      setVerified(result)
      setStep('password')
    })
  }
  function changePassword() {
    const values = recoveryPasswordSchema.safeParse({ grant: verified?.grant, password, confirm, acknowledged })
    if (!values.success) {
      setError(values.error.issues[0]?.message ?? 'Check your new password.')
      return
    }
    void run(async () => {
      setPassword('')
      setConfirm('')
      try {
        await api.post('/auth/recovery/complete', values.data)
        setVerified(null)
        setAcknowledged(false)
        setStep('done')
      } catch (cause) {
        // A submission can be consumed even when the upstream response is lost.
        setVerified(null)
        setRequest(null)
        setAcknowledged(false)
        setStep('details')
        throw cause
      }
    })
  }
  const ready = config.data?.enabled === true
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title={
          <span className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            Forgot password?
          </span>
        }
        description="Recover access to your institutional email using your registered phone."
        className="max-w-md motion-reduce:animate-none"
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm leading-6 text-pink-900">
            <p className="font-semibold">This changes your institutional email password.</p>
            <p className="mt-1 text-xs">
              Your new password will be used for UCC Google Workspace, including institutional email.
            </p>
          </div>
          {step !== 'done' && (
            <ol
              aria-label="Recovery progress"
              className="flex justify-between gap-2 text-xs font-semibold text-slate-500"
            >
              {['Staff details', 'SMS code', 'New password'].map((label, index) => (
                <li
                  key={label}
                  aria-current={index === ['details', 'code', 'password'].indexOf(step) ? 'step' : undefined}
                  className="flex items-center gap-1.5 aria-[current=step]:text-primary"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm text-primary">
                    {index + 1}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
          )}
          {config.isLoading && (
            <p role="status" className="text-sm text-slate-500">
              Checking recovery availability…
            </p>
          )}
          {(config.isError || (config.data && !ready)) && (
            <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              Institutional email recovery is not available yet. Please contact IT support to reset your email password.
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
            >
              {error}
            </p>
          )}
          {pending && (
            <p role="status" className="flex items-center gap-2 text-sm text-primary">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {step === 'details'
                ? 'Requesting your code…'
                : step === 'code'
                  ? 'Verifying your code…'
                  : 'Updating your institutional email password…'}
            </p>
          )}
          {step === 'details' && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                sendCode()
              }}
            >
              <div className="space-y-2">
                <Label htmlFor={`${id}-staff`}>Staff number</Label>
                <Input
                  id={`${id}-staff`}
                  value={staffNo}
                  onChange={(event) => setStaffNo(event.target.value.replace(/\D/g, '').slice(0, 10))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Your staff number"
                  required
                  disabled={pending}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${id}-email`}>Institutional email</Label>
                <Input
                  id={`${id}-email`}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  autoComplete="username"
                  placeholder={`name@${config.data?.domain || 'ucc.edu.gh'}`}
                  required
                  maxLength={254}
                  disabled={pending}
                />
              </div>
              <p className="text-xs leading-6 text-slate-500">
                Your details must match your staff record. The code is sent only to the phone number already registered
                with HR.
              </p>
              <Button type="submit" className="w-full" disabled={!ready || pending || remaining > 0}>
                {remaining > 0 ? `Request another code in ${remaining}s` : 'Send verification code'}
              </Button>
            </form>
          )}
          {step === 'code' && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                verifyCode()
              }}
            >
              <p role="status" className="text-sm leading-7 text-slate-600">
                {request?.message}
              </p>
              <div className="space-y-2">
                <Label htmlFor={`${id}-code`}>SMS verification code</Label>
                <Input
                  id={`${id}-code`}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={6}
                  className="text-center font-mono text-xl tracking-[0.35em]"
                  placeholder="000000"
                  disabled={pending}
                />
              </div>
              <Button type="submit" className="w-full" disabled={pending || code.length !== 6 || !ready}>
                Verify code
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                disabled={pending || remaining > 0 || !ready}
                onClick={sendCode}
              >
                {remaining > 0 ? `Resend code in ${remaining}s` : 'Resend code'}
              </Button>
              <button
                type="button"
                className="w-full text-xs font-semibold text-primary hover:underline"
                disabled={pending}
                onClick={() => {
                  setStep('details')
                  setCode('')
                  setRequest(null)
                  setError('')
                }}
              >
                Use different staff details
              </button>
              <p className="text-xs leading-6 text-slate-500">
                If no code arrives or your registered phone has changed, contact HR to check your record.
              </p>
            </form>
          )}
          {step === 'password' && verified && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                changePassword()
              }}
            >
              <p role="status" className="flex items-center gap-2 text-sm font-semibold text-primary">
                <ShieldCheck className="size-4" aria-hidden="true" />
                Phone verified
              </p>
              <p className="break-all rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary">
                {verified.email}
              </p>
              <p id={`${id}-rules`} className="text-xs leading-6 text-slate-500">
                Use 12–100 characters, including letters, numbers or standard punctuation. Choose a password you do not
                use elsewhere.
              </p>
              <div className="space-y-2">
                <Label htmlFor={`${id}-password`}>New institutional email password</Label>
                <Input
                  id={`${id}-password`}
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={100}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                  aria-describedby={`${id}-rules`}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${id}-confirm`}>Confirm new password</Label>
                <Input
                  id={`${id}-confirm`}
                  type="password"
                  autoComplete="new-password"
                  maxLength={100}
                  required
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  disabled={pending}
                />
              </div>
              <label className="flex cursor-pointer items-start gap-2 text-xs leading-6 text-slate-700">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                  disabled={pending}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                I understand this changes my institutional email password.
              </label>
              <Button type="submit" className="w-full" disabled={pending || !ready || !acknowledged}>
                Change email password
              </Button>
            </form>
          )}
          {step === 'done' && (
            <div role="status" className="space-y-4">
              <p className="flex items-center gap-2 text-lg font-semibold text-primary">
                <Check className="size-5 text-pink-600" aria-hidden="true" />
                Email password changed
              </p>
              <p className="text-sm leading-7 text-slate-600">
                Use your new institutional email password with Google sign-in. You may need to sign in again on your
                email apps.
              </p>
              <Button className="w-full" onClick={() => close(false)}>
                Return to sign in
              </Button>
            </div>
          )}
          {mode === 'admin' && (
            <p className="border-t pt-4 text-xs leading-6 text-slate-500">
              After recovery, use “Continue with Google”. Your separate HRMS admin password is unchanged.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

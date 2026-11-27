// Form B, completed by the supervisor on the official form for the staff
// member's category (lib/appraisal-forms.ts): one rating and the examples that
// support it per competency, then the summary and the overall rating.
// Submitting it also countersigns the staff member's self-appraisal (Form A).
import { useState } from 'react'
import { BookOpen, ChevronDown, Loader2, Send } from 'lucide-react'
import { cn } from '@hrms/ui'
import { api } from '#/lib/api-client'
import { RATING_DEFINITIONS } from '#/lib/appraisal-forms'
import type { Competency } from '#/lib/appraisal-forms'
import { OVERALL_RATINGS, REVIEW_PURPOSES, formASchema } from '#/lib/schemas'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Field } from '#/components/admin/form'
import { useSave } from '#/components/admin/mutations'
import { OVERALL_LABELS } from './shared'

type R = Record<string, any>
type Rating = 'U' | 'S' | 'X' | 'A' | 'E' | 'NA'
type Entry = { rating: Rating | null; example: string }

const TONE: Record<string, string> = {
  U: 'border-red-400 bg-secondary-light text-secondary-light-foreground',
  S: 'border-amber-400 bg-warning-light text-warning-light-foreground',
  X: 'border-slate-500 bg-slate-100 text-slate-800',
  A: 'border-primary bg-primary-soft text-primary',
  E: 'border-emerald-500 bg-success-soft text-emerald-700',
  NA: 'border-slate-400 bg-slate-50 text-slate-600',
}

export function SupervisorFormEditor({
  staffNo,
  year,
  form,
  existing,
  staffName,
  onDone,
}: {
  staffNo: number
  year: string
  /** The official Form B for the staff member's category. */
  form: { code: string; title: string; competencies: Array<Competency> }
  existing: R | null
  staffName: string
  onDone: () => void
}) {
  const prior = new Map<number, R>(((existing?.competencies ?? []) as Array<R>).map((c) => [c.id, c]))
  const [entries, setEntries] = useState<Record<number, Entry>>(() =>
    Object.fromEntries(form.competencies.map((c) => [c.id, { rating: (prior.get(c.id)?.rating as Rating) || null, example: prior.get(c.id)?.example ?? '' }])),
  )
  const [purpose, setPurpose] = useState<string>(existing?.purpose || 'Annual Appraisal')
  const [purposeNote, setPurposeNote] = useState<string>(existing?.purposeNote ?? '')
  const [currYearObj, setCurrYearObj] = useState<string>(existing?.currYearObj ?? '')
  const [devNeeds, setDevNeeds] = useState<string>(existing?.devNeeds ?? '')
  const [overallSummary, setOverallSummary] = useState<string>(existing?.overallSummary ?? '')
  const [supRating, setSupRating] = useState<string>(existing?.supRating ?? '')
  const [confirm, setConfirm] = useState(false)
  const [guide, setGuide] = useState(!existing)
  const [error, setError] = useState<string | null>(null)
  const required = form.competencies.filter((c) => !c.optional)
  const rated = required.filter((c) => entries[c.id]?.rating).length

  const save = useSave((body: unknown) => api.post(`/portal/manage/appraisals/${staffNo}/${year}/form-a`, body), {
    invalidate: ['portal'],
    success: existing ? 'Appraisal updated. The staff member has been asked to comment and sign.' : 'Appraisal completed and self-appraisal countersigned. The staff member has been asked to comment and sign.',
    onDone,
    onError: setError,
  })
  const set = (id: number, patch: Partial<Entry>) => setEntries((s) => ({ ...s, [id]: { ...s[id]!, ...patch } }))
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const missing = required.filter((c) => !entries[c.id]?.rating)
    if (missing.length) return setError(`Rate every competency. Not yet rated: ${missing.map((c) => c.title).join(', ')}.`)
    const body = {
      purpose,
      purposeNote,
      ratings: form.competencies.map((c) => ({ competency: c.id, rating: entries[c.id]?.rating ?? null, example: entries[c.id]?.example ?? '' })),
      currYearObj,
      devNeeds,
      overallSummary,
      supRating,
      confirm,
    }
    const parsed = formASchema.safeParse(body)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the form')
    save.mutate(body)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <Card>
        <CardBody className="space-y-4">
          <div>
            <p className="eyebrow">Form B · Staff Performance Appraisal Form (Supervisor)</p>
            <p className="mt-0.5 font-bold text-slate-900">{form.title}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Purpose of current review" required>
              <NativeSelect value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                {REVIEW_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {purpose === 'Special' && (
              <Field label="What the special review is for" required>
                <Input value={purposeNote} onChange={(e) => setPurposeNote(e.target.value)} placeholder="e.g. Confirmation of appointment" />
              </Field>
            )}
          </div>
          <div className="rounded-xl border border-secondary-strong/25 bg-secondary-light/40">
            <button type="button" onClick={() => setGuide((g) => !g)} aria-expanded={guide} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-800">
              <BookOpen className="size-4 text-secondary-light-foreground" />
              <span className="flex-1">What the ratings mean</span>
              <ChevronDown className={cn('size-4 text-slate-500 transition-transform', guide && 'rotate-180')} />
            </button>
            {guide && (
              <dl className="grid gap-px border-t border-secondary-strong/15 bg-secondary-strong/15 sm:grid-cols-5">
                {RATING_DEFINITIONS.map((r) => (
                  <div key={r.code} className="bg-white/80 px-3 py-2.5">
                    <dt className="text-xs font-bold text-slate-900">{r.label}</dt>
                    <dd className="mt-0.5 text-[0.72rem] leading-snug text-slate-600">{r.definition}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </CardBody>
      </Card>

      {form.competencies.map((c, i) => {
        const e = entries[c.id]!
        return (
          <section key={c.id} className={cn('overflow-hidden rounded-2xl border bg-white', e.rating && 'border-primary/25')}>
            <header className="flex items-start gap-3 border-b bg-slate-50/70 px-5 py-3.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white font-mono text-xs font-bold text-slate-600 ring-1 ring-border">{i + 1}</span>
              <h3 className="min-w-0 flex-1 pt-0.5 font-bold text-slate-900">{c.title}</h3>
              {c.optional && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[0.68rem] font-semibold text-slate-500">Where applicable</span>}
            </header>
            <div className="space-y-4 px-5 py-4">
              {c.bullets.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
                  {c.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <div role="radiogroup" aria-label={`Rating for ${c.title}`} className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {[...RATING_DEFINITIONS, ...(c.optional ? [{ code: 'NA' as const, letter: 'N/A', label: 'Not applicable', definition: '' }] : [])].map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    role="radio"
                    aria-checked={e.rating === r.code}
                    title={r.definition || r.label}
                    onClick={() => set(c.id, { rating: e.rating === r.code ? null : r.code })}
                    className={cn(
                      'rounded-xl border px-2 py-2 text-xs font-semibold transition-colors',
                      e.rating === r.code ? TONE[r.code] : 'bg-white text-slate-600 hover:border-slate-300',
                    )}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <Field label="Examples that support the rating">
                <Textarea rows={2} className="min-h-0" value={e.example} onChange={(ev) => set(c.id, { example: ev.target.value })} placeholder="What the staff member did during the year that shows this rating" />
              </Field>
            </div>
          </section>
        )
      })}

      <Card>
        <CardBody className="space-y-4">
          <Field label="Summary of current year objectives">
            <Textarea rows={3} value={currYearObj} onChange={(e) => setCurrYearObj(e.target.value)} />
          </Field>
          <Field label="Identify development needs (specified areas)">
            <Textarea rows={3} value={devNeeds} onChange={(e) => setDevNeeds(e.target.value)} />
          </Field>
          <Field label="Supervisor’s overall summary" required>
            <Textarea rows={4} value={overallSummary} onChange={(e) => setOverallSummary(e.target.value)} />
          </Field>
          <Field label="Supervisor’s overall rating" required>
            <div role="radiogroup" className="flex flex-wrap gap-2">
              {OVERALL_RATINGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={supRating === r}
                  onClick={() => setSupRating(r)}
                  className={cn('rounded-full border px-3.5 py-1.5 text-xs font-semibold', supRating === r ? 'border-primary bg-primary text-white' : 'bg-white text-slate-600 hover:border-border-strong')}
                >
                  {OVERALL_LABELS[r]}
                </button>
              ))}
            </div>
          </Field>
          <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
            <span>
              I confirm this appraisal is my fair assessment and sign it as the supervisor. This also countersigns {staffName}’s self-appraisal (Form A), which they can then no
              longer change. Next, schedule a meeting to discuss it; {staffName} adds their comments and signs.
            </span>
          </label>
          {error && <p className="rounded-xl bg-secondary-light px-3 py-2 text-sm font-medium text-secondary-light-foreground">{error}</p>}
        </CardBody>
      </Card>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-2xl border bg-white/90 px-5 py-3 shadow-sm backdrop-blur">
        <span className="mr-auto text-xs text-muted-foreground">
          {rated} of {required.length} competencies rated
        </span>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Send />} {existing ? 'Save and send to staff member' : 'Sign, countersign and send'}
        </Button>
      </div>
    </form>
  )
}

// Pieces shared by the staff and head appraisal pages.
// Form A = the staff member's self-appraisal; Form B = the supervisor's appraisal.
// (The API still calls the supervisor's form `formA` and the self-appraisal
// `formB`, after the legacy tables: see server/api/lib/appraisal.ts.)
import { cn } from '@hrms/ui'
import { APPRAISAL_RATINGS } from '#/lib/schemas'
import { date, dateTime } from '#/lib/format'
import { FORM_TITLES } from '#/lib/appraisal-forms'
import type { AppraisalFormCode, WorkflowStep } from '#/lib/appraisal-forms'
import { Check } from 'lucide-react'
import { Badge } from '#/components/ui/badge'
import { Card, CardBody, CardHeader } from '#/components/ui/card'
import { DetailList } from '#/components/admin/page'

type R = Record<string, any>
export type RatingCode = keyof typeof APPRAISAL_RATINGS

export const RATING_CODES = Object.keys(APPRAISAL_RATINGS) as Array<RatingCode>
const RATING_STYLES: Record<string, string> = {
  U: 'bg-secondary-light text-secondary-light-foreground',
  S: 'bg-warning-light text-warning-light-foreground',
  X: 'bg-slate-100 text-slate-700',
  A: 'bg-primary-soft text-primary',
  E: 'bg-success-soft text-emerald-700',
  NA: 'bg-slate-50 text-slate-500 ring-1 ring-slate-200',
}
export const OVERALL_LABELS: Record<string, string> = { Unsatisfactory: 'Unsatisfactory', satisfactory: 'Satisfactory', Successful: 'Successful', 'Above Expectations': 'Above expectations', Exceptional: 'Exceptional' }

export function RatingChip({ code }: { code: string | null }) {
  if (!code) return <span className="text-xs text-muted-foreground">Not rated</span>
  return (
    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', RATING_STYLES[code])}>
      {code === 'NA' ? 'Not applicable' : (APPRAISAL_RATINGS[code as RatingCode] ?? code)}
    </span>
  )
}

/** The supervisor's appraisal (Form B). */
export function SupervisorFormStatus({ status }: { status: number | null | undefined }) {
  if (!status) return <Badge>Not started</Badge>
  return status >= 2 ? <Badge tone="success">Signed by both</Badge> : <Badge tone="warning">Waiting for the staff member</Badge>
}
/** The self-appraisal (Form A): open for edits until the supervisor countersigns it. */
export function SelfFormStatus({ status }: { status: number | null | undefined }) {
  if (!status) return <Badge>Not submitted</Badge>
  return status >= 2 ? <Badge tone="success">Countersigned</Badge> : <Badge tone="warning">Waiting for countersignature</Badge>
}

/** The supervisor's appraisal (Form B) as written: header, ratings by competency, summary and sign-offs. */
export function SupervisorFormView({ form }: { form: R }) {
  const cats = new Map<string, Array<R>>()
  for (const a of (form.answers ?? []) as Array<R>) {
    const key = a.catName ?? 'Other'
    if (!cats.has(key)) cats.set(key, [])
    cats.get(key)!.push(a)
  }
  const competencies = (form.competencies ?? null) as Array<R> | null
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={`Appraisal ${form.year} · Form B`}
          description={[form.formCode ? FORM_TITLES[form.formCode as AppraisalFormCode] : null, form.purpose, form.purposeNote].filter(Boolean).join(' · ') || undefined}
        />
        <CardBody>
          <DetailList
            columns={3}
            items={[
              ['Supervisor', form.supervisorName],
              ['Supervisor’s rank', form.supervisorsRank],
              ['Overall rating', OVERALL_LABELS[form.supRating] ?? form.supRating],
              ['Completed', date(form.supSignedAt)],
              ['Signed by staff', form.empSignedAt ? date(form.empSignedAt) : form.status >= 2 ? 'Yes' : 'Not yet'],
            ]}
          />
        </CardBody>
      </Card>
      {competencies ? (
        <Card>
          <CardHeader title="Ratings by competency" />
          <ol className="divide-y">
            {competencies.map((c, i) => (
              <li key={c.id} className="grid gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    <span className="mr-1.5 font-mono text-xs text-muted-foreground">{i + 1}.</span>
                    {c.title}
                  </p>
                  {c.bullets?.length > 0 && (
                    <details className="mt-1 text-xs text-muted-foreground">
                      <summary className="cursor-pointer select-none hover:text-slate-700">What this covers</summary>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5">
                        {c.bullets.map((b: string) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {c.example && <p className="mt-1.5 text-sm whitespace-pre-line text-slate-600">{c.example}</p>}
                </div>
                <div className="sm:pt-0.5">
                  <RatingChip code={c.rating} />
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        [...cats.entries()].map(([cat, answers]) => (
          <Card key={cat}>
            <CardHeader title={cat} />
            <ul className="divide-y">
              {answers.map((a) => (
                <li key={a.questionId} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1.5 px-5 py-3">
                  <span className="min-w-0 flex-1 text-sm text-slate-700">
                    {a.question}
                    {a.example && <span className="mt-1 block text-xs text-muted-foreground">Example: {a.example}</span>}
                  </span>
                  <RatingChip code={a.rating} />
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
      <Card>
        <CardHeader title="Summary" />
        <CardBody className="space-y-4 text-sm">
          <Block label="Summary of current year objectives" text={form.currYearObj} />
          <Block label="Development needs (specified areas)" text={form.devNeeds} />
          <Block label="Supervisor’s overall summary" text={form.overallSummary} />
          <Block label="Employee’s comments" text={form.empComments} />
        </CardBody>
      </Card>
    </div>
  )
}

/** Where the appraisal process stands, step by step (the form's instructions), with room for the supervisor's actions. */
export function AppraisalWorkflow({ steps, actions }: { steps: Array<WorkflowStep>; actions?: React.ReactNode }) {
  const next = steps.findIndex((s) => !s.done)
  const fmt = (v: string | null | undefined) => {
    if (!v) return null
    const t = String(v)
    return /\d{2}:\d{2}/.test(t) && !/ 00:00:00$/.test(t) ? dateTime(t.replace(' ', 'T')) : date(t, 'long')
  }
  return (
    <Card>
      <CardHeader title="Appraisal process" description="The steps the appraisal policy sets out, and where this appraisal is." action={actions} />
      <ol className="px-5 py-4">
        {steps.map((s, i) => (
          <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className={cn('absolute top-7 bottom-0 left-[0.8rem] w-px', s.done ? 'bg-emerald-300' : 'bg-slate-200')} />}
            <span
              className={cn(
                'relative z-[1] flex size-[1.6rem] shrink-0 items-center justify-center rounded-full text-[0.7rem] font-bold',
                s.done ? 'bg-emerald-500 text-white' : i === next ? 'bg-primary text-white ring-4 ring-primary/15' : 'border border-slate-300 bg-white text-slate-500',
              )}
            >
              {s.done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={cn('text-sm', s.done ? 'text-slate-800' : i === next ? 'font-semibold text-slate-900' : 'text-muted-foreground')}>{s.label}</p>
              {(s.at || s.note) && (
                <p className="text-xs text-muted-foreground">{[s.done || s.key === 'scheduled' || s.key === 'expectations' ? fmt(s.at) : null, s.note].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** The self-appraisal (Form A) as written. */
export function SelfFormView({ form }: { form: R }) {
  return (
    <Card>
      <CardHeader title={`Self-appraisal ${form.year} · Form A`} description={`Submitted ${date(form.submittedAt)}${form.supSignedAt ? ` · countersigned ${date(form.supSignedAt)}` : ''}`} />
      <CardBody className="space-y-4 text-sm">
        <DetailList items={[['Supervisor', form.supervisorName], ['Supervisor’s rank', form.supervisorsRank]]} />
        <Block label="Main accomplishments" text={form.accomplishments} />
        <Block label="Barriers and challenges" text={form.barriersChallenges} />
        <Block label="How the barriers affected your goals" text={form.barriersChallengesGoal} />
        <Block label="Strengths and areas to improve" text={form.strengthImprovement} />
        <Block label="New knowledge and skills gained" text={form.newKnowledge} />
        <Block label="Other information" text={form.otherInformation} />
      </CardBody>
    </Card>
  )
}

function Block({ label, text }: { label: string; text: string | null | undefined }) {
  return (
    <div>
      <p className="eyebrow mb-1">{label}</p>
      <p className="break-words whitespace-pre-line text-slate-700">{text || '—'}</p>
    </div>
  )
}

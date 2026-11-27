// The senior and junior staff promotion form (files/forms, "Application Form
// for Promotion/Upgrading (Junior & Senior Staff)") as filled in: Part I by the
// applicant, and Parts II and III by the head/supervisor (confidential: HR and
// the head who wrote it only).
import { CheckCircle2, Lock, XCircle } from 'lucide-react'
import { date } from '#/lib/format'
import { Card, CardBody, CardHeader } from '#/components/ui/card'
import { ASSESSMENT_FIELDS } from './labels'

type R = Record<string, any>

/** Whether a file was filled on the official staff form (rather than the older dossier). */
export const hasStaffForm = (d: R | null | undefined) => Boolean(d && (d.dutiesPerformed || d.justification || d.highestQualification))

const Html = ({ html }: { html: string | null | undefined }) =>
  html && /<[a-z][\s\S]*>/i.test(html) ? (
    <div className="prose-sm max-w-none text-sm text-slate-700 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <p className="text-sm whitespace-pre-line text-slate-700">{html || '—'}</p>
  )

export function StaffFormCard({ details, applicant }: { details: R | null | undefined; applicant?: { fullName?: string; staffNo?: number | string } }) {
  const d = (details ?? {}) as R
  const items: Array<[string, React.ReactNode]> = [
    ...(applicant?.fullName ? ([['Name', applicant.fullName]] as Array<[string, React.ReactNode]>) : []),
    ['Staff number', [applicant?.staffNo ?? d.staffNo, d.staffCategory === 'JS' ? 'Junior Staff' : d.staffCategory === 'SS' ? 'Senior Staff' : null].filter(Boolean).join(' · ')],
    ['Date of birth', d.dob ? date(d.dob, 'long') : null],
    ['Contact · Email', [d.tel, d.email].filter(Boolean).join(' · ')],
    ['Current designation/rank', d.presentRank],
    ['Date promoted to current designation/rank', d.prEdate ? date(d.prEdate, 'long') : null],
    ['Current salary scale and step', d.salaryScale],
    ['Highest academic/professional qualification', d.highestQualification],
    ['Current department', d.dept],
    ['Last department served', d.lastDepartment],
  ]
  return (
    <Card>
      <CardHeader title="Part I · Applicant’s personal data" description="As submitted on the Application Form for Promotion/Upgrading (Junior & Senior Staff)" />
      <CardBody className="space-y-5">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {items.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="eyebrow">{label}</dt>
              <dd className="mt-0.5 text-sm break-words text-slate-800">{value || '—'}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-4 border-t pt-4">
          <div>
            <p className="mb-1 text-sm font-bold text-slate-900">Duties performed in current designation/rank</p>
            <Html html={d.dutiesPerformed} />
          </div>
          <div>
            <p className="mb-1 text-sm font-bold text-slate-900">Justification for promotion</p>
            <Html html={d.justification} />
          </div>
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold">Declaration: </span>
            {d.consentAt
              ? `Confirmed and consented to electronically by ${d.consentName ?? applicant?.fullName ?? 'the applicant'} on ${date(d.consentAt, 'long')}.`
              : d.signature
                ? 'Signed (signature on file).'
                : 'Not yet confirmed.'}
          </p>
        </div>
      </CardBody>
    </Card>
  )
}

/** Parts II and III: the head/supervisor's general assessment and recommendation. */
export function AssessmentCard({ assessment, note }: { assessment: R | null | undefined; note?: string }) {
  if (!assessment) return null
  const yes = Boolean(assessment.recommend)
  return (
    <Card className="border-amber-200">
      <CardHeader
        title="Parts II & III · Head/supervisor’s assessment"
        description={note ?? 'Confidential: forwarded to the Directorate of Human Resource; not shown to the applicant.'}
        action={<Lock className="size-4 text-amber-600" />}
      />
      <CardBody className="space-y-4">
        {ASSESSMENT_FIELDS.map(([key, mark, label]) => (
          <div key={key}>
            <p className="mb-0.5 text-sm font-bold text-slate-900">
              {mark}. {label}
            </p>
            <p className="text-sm whitespace-pre-line text-slate-700">{assessment[key] || '—'}</p>
          </div>
        ))}
        <div className={`flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 ${yes ? 'bg-emerald-50 text-emerald-800' : 'bg-secondary-light text-secondary-light-foreground'}`}>
          {yes ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />}
          <p className="text-sm">
            <span className="font-bold">Part III · Recommendation: {yes ? 'Yes' : 'No'}</span> — {yes ? 'recommended' : 'not recommended'} for promotion/upgrading to assume higher responsibility.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {assessment.assessorName ?? 'Head/supervisor'} ({assessment.assessorStaffNo}) · signed electronically on {date(assessment.updatedAt ?? assessment.createdAt, 'long')}
        </p>
      </CardBody>
    </Card>
  )
}

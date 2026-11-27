import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { properName } from '#/lib/text-case'
import { PrintPage, PrintParticulars, PrintSection } from '#/components/print/sheet'

// The staff member's self-appraisal (Form A).
export const Route = createFileRoute('/print/self-appraisal/$id')({
  // ?from=manage: a supervisor printing a team member's (staff portal).
  validateSearch: z.object({ from: z.enum(['manage']).optional() }),
  head: () => ({ meta: [{ title: 'Staff self-appraisal (Form A) · UCC HRMS' }] }),
  component: PrintSelfAppraisal,
})

const QUESTIONS: Array<[key: string, label: string]> = [
  ['accomplishments', 'Main accomplishments during the year under review'],
  ['barriersChallenges', 'Barriers and challenges faced'],
  ['barriersChallengesGoal', 'How the barriers and challenges affected the achievement of goals'],
  ['strengthImprovement', 'Strengths, and areas for improvement'],
  ['newKnowledge', 'New knowledge and skills gained'],
  ['otherInformation', 'Any other information for the supervisor'],
]

function PrintSelfAppraisal() {
  const { id } = Route.useParams()
  const { from } = Route.useSearch()
  const endpoint = from === 'manage' ? `/portal/manage/appraisals/self/${id}` : `/portal/appraisal/b/${id}`
  const { data: f, isLoading, error } = useQuery({ queryKey: ['print', 'self-appraisal', id, from ?? 'portal'], queryFn: () => api.get<Record<string, any>>(endpoint) })
  // Printable once the supervisor has countersigned it (on completing Form B).
  const notReady = f && Number(f.appStatus) < 2 ? 'The self-appraisal can be printed once the supervisor has countersigned it, which happens when they complete Form B.' : null
  return (
    <PrintPage
      title="Staff Self-Appraisal (Form A)"
      subtitle={f ? `Year under review: ${f.year} · Countersigned ${date(f.supSignedAt, 'long')}` : undefined}
      loading={isLoading}
      error={error ? errorMessage(error) : notReady}
      backTo={from === 'manage' ? '/portal/manage/appraisals' : '/portal/appraisal'}
    >
      {f && (
        <>
          <PrintSection>A. Particulars of staff member</PrintSection>
          <PrintParticulars
            items={[
              ['Name', f.staff?.fullName],
              ['Staff number', f.staff?.staffNo],
              ['Rank / position', properName(f.staff?.jobTitle)],
              ['Grade', f.staff?.grade],
              ['Department / unit', properName(f.staff?.unitName)],
              ['Year under review', f.year],
              ['Supervisor', f.supervisorName],
              ['Supervisor’s rank', f.supervisorsRank],
            ]}
          />

          <PrintSection>B. Self-appraisal</PrintSection>
          <table className="text-[10.5pt]">
            <tbody>
              {QUESTIONS.map(([key, label], i) => (
                <tr key={key}>
                  <td className="cell w-[7mm] text-center font-bold">{i + 1}.</td>
                  <td className="cell">
                    <p className="font-bold">{label}</p>
                    <p className="mt-1 min-h-[12mm] break-words whitespace-pre-line">{f[key] || '—'}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Kept together so the heading never sits alone at the foot of a page. */}
          <div className="print-avoid-break">
            <PrintSection>C. Declaration and countersignature</PrintSection>
            <table className="text-[10.5pt]">
              <tbody>
                <tr>
                  <td className="cell w-1/2">
                    <p className="font-bold">Staff member</p>
                    <p className="mt-1">I confirm this self-appraisal is a true account of my year.</p>
                    <p className="mt-2">
                      Signed electronically ({f.empSigned || 'Employee Signed'}) on {date(f.submittedAt, 'long')}.
                    </p>
                  </td>
                  <td className="cell">
                    <p className="font-bold">Supervisor’s countersignature</p>
                    <p className="mt-1">Countersigned by {properName(f.countersignedBy) || f.supervisorName} on completing the supervisor’s appraisal (Form B).</p>
                    <p className="mt-2">
                      Signed electronically ({f.supSigned || 'Supervisor Signed'}) on {date(f.supSignedAt, 'long')}.
                    </p>
                  </td>
                </tr>
                <tr className="h-[16mm]">
                  <td className="cell align-bottom text-[9pt]">Staff member’s signature &amp; date</td>
                  <td className="cell align-bottom text-[9pt]">Supervisor’s signature &amp; date</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </PrintPage>
  )
}

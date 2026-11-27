import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { api, errorMessage } from '#/lib/api-client'
import { APPRAISAL_RATINGS } from '#/lib/schemas'
import { date } from '#/lib/format'
import { properName } from '#/lib/text-case'
import { OVERALL_LABELS } from '#/components/appraisal/shared'
import { FORM_TITLES, RATING_DEFINITIONS } from '#/lib/appraisal-forms'
import type { AppraisalFormCode } from '#/lib/appraisal-forms'
import { PrintPage, PrintParticulars, PrintSection } from '#/components/print/sheet'

// The supervisor's appraisal of the staff member (Form B), printable once the
// staff member has commented on and signed it (signed by both).
export const Route = createFileRoute('/print/appraisal/$year')({
  head: () => ({ meta: [{ title: 'Staff appraisal (Form B) · UCC HRMS' }] }),
  component: PrintAppraisal,
})

type R = Record<string, any>

function PrintAppraisal() {
  const { year } = Route.useParams()
  const {
    data: f,
    isLoading,
    error,
  } = useQuery({ queryKey: ['print', 'appraisal', year], queryFn: () => api.get<R>(`/portal/appraisal/a/${year}`) })
  const notReady =
    f && Number(f.status) < 2 ? 'The appraisal can be printed once you have added your comments and signed it.' : null

  // Questions grouped by competency, in the order they were rated.
  const cats = new Map<string, Array<R>>()
  for (const a of (f?.answers ?? []) as Array<R>) {
    const key = a.catName ?? 'Other'
    if (!cats.has(key)) cats.set(key, [])
    cats.get(key)!.push(a)
  }
  // Questions are numbered straight through, across categories.
  const groups = [...cats.entries()].map(([cat, answers], i, all) => ({
    cat,
    answers,
    start: all.slice(0, i).reduce((t, [, x]) => t + x.length, 0),
  }))

  return (
    <PrintPage
      title={
        f?.formCode
          ? `Staff Performance Appraisal Form (Supervisor) · ${FORM_TITLES[f.formCode as AppraisalFormCode]}`
          : 'Staff Appraisal (Form B)'
      }
      subtitle={f ? `Year under review: ${f.year}${f.purpose ? ` · ${f.purpose}` : ''} · Signed by both` : undefined}
      loading={isLoading}
      error={error ? errorMessage(error) : notReady}
      backTo="/portal/appraisal"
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
              ['Purpose of review', [f.purpose, f.purposeNote].filter(Boolean).join(': ') || null],
              ['Overall rating', OVERALL_LABELS[f.supRating] ?? f.supRating],
            ]}
          />

          <PrintSection>B. Ratings by competency</PrintSection>
          {f.competencies ? (
            <>
              <p className="mb-2 text-[9.5pt]">
                <span className="font-bold">Key: </span>
                {RATING_DEFINITIONS.map((r) => `${r.letter} = ${r.label}`).join(' · ')}
              </p>
              <table className="text-[9.5pt]">
                <thead>
                  <tr>
                    <th className="cell bg-[#ededed] text-left font-bold">Competency</th>
                    {RATING_DEFINITIONS.map((r) => (
                      <th key={r.code} className="cell w-[7mm] bg-[#ededed] text-center font-bold" title={r.label}>
                        {r.letter}
                      </th>
                    ))}
                    <th className="cell w-[48mm] bg-[#ededed] text-left font-bold">Examples that support rating</th>
                  </tr>
                </thead>
                <tbody>
                  {(f.competencies as Array<R>).map((c) => (
                    <tr key={c.id} className="print-avoid-break">
                      <td className="cell">
                        <p className="font-bold">{c.title}:</p>
                        {c.bullets?.length > 0 && (
                          <ul className="mt-0.5 list-disc pl-[5mm] text-[9pt]">
                            {c.bullets.map((b: string) => (
                              <li key={b}>{b}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                      {RATING_DEFINITIONS.map((r) => (
                        <td key={r.code} className="cell text-center align-middle text-[11pt] font-bold">
                          {c.rating === r.code ? '✓' : ''}
                        </td>
                      ))}
                      <td className="cell text-[9pt] whitespace-pre-line">
                        {c.rating === 'NA' ? 'Not applicable' : c.example || ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <>
              <p className="mb-2 text-[9.5pt]">
                <span className="font-bold">Key: </span>
                {Object.entries(APPRAISAL_RATINGS)
                  .map(([code, label]) => `${code} = ${label}`)
                  .join(' · ')}
              </p>
              <table className="text-[10pt]">
                <thead>
                  <tr>
                    <th className="cell w-[8mm] bg-[#ededed] text-center font-bold">#</th>
                    <th className="cell bg-[#ededed] text-left font-bold">Question</th>
                    <th className="cell w-[40mm] bg-[#ededed] text-left font-bold">Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <CategoryRows key={g.cat} cat={g.cat} answers={g.answers} start={g.start} />
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="print-avoid-break">
            <PrintSection>C. Summary</PrintSection>
            <table className="text-[10.5pt]">
              <tbody>
                {(
                  [
                    ['Summary of current year objectives', f.currYearObj],
                    ['Development needs (specified areas)', f.devNeeds],
                    ['Supervisor’s overall summary', f.overallSummary],
                    ['Supervisor’s overall rating', OVERALL_LABELS[f.supRating] ?? f.supRating],
                  ] as Array<[string, string | null]>
                ).map(([label, text]) => (
                  <tr key={label} className="print-avoid-break">
                    <td className="cell">
                      <p className="font-bold">{label}</p>
                      <p className="mt-1 break-words whitespace-pre-line">{text || '—'}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(f.meetingAt || f.meetingHeldOn || f.expectationsAt) && (
            <p className="mt-3 text-[9.5pt]">
              {f.meetingHeldOn
                ? `Appraisal meeting held on ${date(f.meetingHeldOn, 'long')}.`
                : f.meetingAt
                  ? `Appraisal meeting scheduled for ${date(f.meetingAt, 'long')}.`
                  : ''}
              {f.expectationsAt ? ` Expectations meeting for the coming year: ${date(f.expectationsAt, 'long')}.` : ''}
            </p>
          )}

          <div className="print-avoid-break">
            <PrintSection>D. Employee comments</PrintSection>
            <table className="text-[10.5pt]">
              <tbody>
                <tr>
                  <td className="cell">
                    <p className="min-h-[12mm] break-words whitespace-pre-line">{f.empComments || 'No comments.'}</p>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Kept together so the heading never sits alone at the foot of a page. */}
          <div className="print-avoid-break">
            <PrintSection>E. Signatures</PrintSection>
            <table className="text-[10.5pt]">
              <tbody>
                <tr>
                  <td className="cell w-1/2">
                    <p className="font-bold">Supervisor</p>
                    <p className="mt-1">{f.supervisorName}</p>
                    <p className="mt-2">{signedLine(f.supSigned || 'Supervisor Signed', f.supSignedAt)}</p>
                  </td>
                  <td className="cell">
                    <p className="font-bold">Staff member</p>
                    <p className="mt-1">{f.staff?.fullName}</p>
                    <p className="mt-2">{signedLine(f.empSigned || 'Employee Signed', f.empSignedAt)}</p>
                  </td>
                </tr>
                <tr className="h-[16mm]">
                  <td className="cell align-bottom text-[9pt]">Supervisor’s signature &amp; date</td>
                  <td className="cell align-bottom text-[9pt]">Staff member’s signature &amp; date</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </PrintPage>
  )
}

/** Older records may carry the signature without its date. */
const signedLine = (mark: string, at: string | null | undefined) =>
  `Signed electronically (${mark})${at ? ` on ${date(at, 'long')}` : ''}.`

function CategoryRows({ cat, answers, start }: { cat: string; answers: Array<R>; start: number }) {
  return (
    <>
      <tr className="print-avoid-break">
        <td className="cell bg-[#f5f5f5] font-bold" colSpan={3}>
          {cat}
        </td>
      </tr>
      {answers.map((a, i) => (
        <tr key={a.questionId} className="print-avoid-break">
          <td className="cell text-center">{start + i + 1}</td>
          <td className="cell">
            {a.question}
            {a.example && <span className="mt-0.5 block text-[9pt] italic">Example: {a.example}</span>}
          </td>
          <td className="cell whitespace-nowrap">
            {a.rating
              ? `${a.rating} · ${APPRAISAL_RATINGS[a.rating as keyof typeof APPRAISAL_RATINGS] ?? a.rating}`
              : 'Not rated'}
          </td>
        </tr>
      ))}
    </>
  )
}

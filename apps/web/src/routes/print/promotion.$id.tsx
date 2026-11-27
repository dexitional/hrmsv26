import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { PROMOTION_LEVELS } from '@hrms/db/types'
import { api, errorMessage } from '#/lib/api-client'
import { date, dateTime } from '#/lib/format'
import { GROUP_LABELS } from '#/lib/labels'
import { PrintPage, PrintParticulars, PrintSection, PrintTable } from '#/components/print/sheet'
import { FORM_SECTIONS } from '#/components/promotions/form-sections'
import { ASSESSMENT_FIELDS, STAFF_KIND_LABELS, dossierLabel } from '#/components/promotion/labels'
import { hasStaffForm } from '#/components/promotion/staff-form-view'
import { PROMOTION_DETAIL_FIELDS } from '#/lib/schemas'

export const Route = createFileRoute('/print/promotion/$id')({
  head: () => ({ meta: [{ title: 'Application for appointment / promotion · UCC HRMS' }] }),
  component: PrintPromotion,
})

function PrintPromotion() {
  const { id } = Route.useParams()
  const {
    data: a,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['promotion', id],
    queryFn: () => api.get<Record<string, any>>(`/promotions/applications/${id}`),
  })
  const form = a?.form
  const staffForm = Boolean(a?.staffRoute && hasStaffForm(form))
  return (
    <PrintPage
      title={
        staffForm
          ? 'Application Form for Promotion/Upgrading (Junior & Senior Staff)'
          : a
            ? `Application for ${a.type === 1 ? 'Renewal of Contract' : a.type === 2 ? 'Appointment' : 'Promotion'}`
            : 'Application'
      }
      subtitle={a ? `#${a.id} · ${a.fullName} · ${PROMOTION_LEVELS[a.promoStatus] ?? ''}` : undefined}
      loading={isLoading}
      error={error ? errorMessage(error) : null}
    >
      {a && a.staffRoute && hasStaffForm(form) ? (
        <StaffFormPrint a={a} />
      ) : (
        a && (
          <>
            <PrintSection>A. Particulars of applicant</PrintSection>
            <PrintParticulars
              items={[
                ['Name', a.fullName],
                ['Staff number', a.staffNo],
                ['Present rank', a.staff?.jobTitle ?? a.currentTitle],
                ['Position applied for', a.positionTitle],
                ['Department', form?.dept ?? a.unitName],
                ['College', form?.college],
                ['Category', a.staff?.staffGroup ? GROUP_LABELS[a.staff.staffGroup] : null],
                ['Kind of application', a.type === 0 ? a.promoComments : a.typeLabel],
                ['Date of first appointment', date(a.staff?.firstAppointDate)],
                ['Present rank since', date(form?.prEdate)],
                ['Email', form?.email ?? a.staff?.uccMail],
                ['Telephone', form?.tel ?? a.staff?.phone],
              ]}
            />
            {form && (
              <>
                <PrintSection>B. Application details</PrintSection>
                {FORM_SECTIONS.filter(([k]) => form[k]).map(([k, label]) => (
                  <section key={k} className="print-avoid-break mb-3">
                    {/* Senior and junior staff: their form's wording. */}
                    <p className="text-[10pt] font-bold">
                      {a.staffRoute && (PROMOTION_DETAIL_FIELDS as ReadonlyArray<string>).includes(k)
                        ? dossierLabel(k as (typeof PROMOTION_DETAIL_FIELDS)[number], 'staff').label
                        : label}
                    </p>
                    <div
                      className="report-content font-sans text-[9.5pt]"
                      dangerouslySetInnerHTML={{ __html: form[k] }}
                    />
                  </section>
                ))}
              </>
            )}
            {a.papers.length > 0 && (
              <>
                <PrintSection>
                  {a.staffRoute ? 'C. Supporting documents submitted' : 'C. Papers submitted'}
                </PrintSection>
                <PrintTable
                  head={['#', 'Title']}
                  rows={a.papers.map((p: Record<string, any>, i: number) => [i + 1, p.title])}
                />
              </>
            )}
            {a.assessors.length > 0 && (
              <>
                <PrintSection>D. Assessors</PrintSection>
                <PrintTable
                  head={['Name', 'Rank', 'Institution', 'Specialization']}
                  rows={a.assessors.map((x: Record<string, any>) => [
                    `${x.fname} ${x.lname}`,
                    x.eduLevel,
                    x.institution,
                    x.specialArea,
                  ])}
                />
              </>
            )}
            <PrintSection>{a.assessors.length ? 'E' : 'D'}. Processing record</PrintSection>
            <PrintTable
              head={['Date', 'Stage', 'Action', 'By', 'Comments']}
              rows={a.activities.map((x: Record<string, any>) => [
                dateTime(x.activityDate),
                PROMOTION_LEVELS[Number(x.promoStatus)] ?? '',
                x.stageActivity,
                [x.userName, x.unitName].filter(Boolean).join(', '),
                x.comments,
              ])}
            />
            <table className="print-avoid-break mt-6 text-[10pt]">
              <tbody>
                <tr className="h-[22mm]">
                  <td className="cell w-1/2 align-bottom">Director, Human Resource (signature & date)</td>
                  <td className="cell align-bottom">
                    Current status: {PROMOTION_LEVELS[a.promoStatus]}
                    {a.hrStepLabel ? ` — ${a.hrStepLabel}` : ''}
                  </td>
                </tr>
              </tbody>
            </table>
          </>
        )
      )}
    </PrintPage>
  )
}

type R = Record<string, any>

/** A label and value on a dotted line, as on the paper form. */
function Line({ n, label, value }: { n?: string; label: string; value: React.ReactNode }) {
  return (
    <div className="print-avoid-break flex items-end gap-2 py-[1.2mm]">
      {n && <span className="w-[8mm] shrink-0">{n}.</span>}
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 flex-1 border-b border-dotted border-black px-1 pb-px font-bold">
        {value || '\u00a0'}
      </span>
    </div>
  )
}

function Block({ n, label, html }: { n: string; label: string; html: string | null | undefined }) {
  return (
    <div className="print-avoid-break py-[1.2mm]">
      <p>
        <span className="inline-block w-[8mm]">{n}.</span>
        {label}:
      </p>
      <div className="ml-[8mm] min-h-[14mm] border-b border-dotted border-black pb-1">
        {html ? (
          <div
            className="report-content text-[10.5pt] !text-black [&_p]:my-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : null}
      </div>
    </div>
  )
}

/**
 * The Directorate of HR's form for senior and junior staff, filled in: Part I
 * by the applicant, Parts II and III by the head/supervisor (from the admin
 * only: the form is confidential to HR once the head has completed it).
 */
function StaffFormPrint({ a }: { a: R }) {
  const f = (a.form ?? {}) as R
  const as = a.staffAssessment as R | null
  const papers = ((a.papers ?? []) as Array<R>).filter((p) => p.title)
  return (
    <div className="text-[10.5pt] leading-snug">
      <p className="mb-3 text-[10pt] italic">
        This form is to be completed and submitted together with the applicant’s certificate(s), Curriculum Vitae (C.
        V.) and other necessary documents to the Director, Directorate of Human Resource, University of Cape Coast.
      </p>
      <Line
        label={`Application for ${(STAFF_KIND_LABELS[a.promoComments] ?? 'promotion/upgrading').toLowerCase()} to the post of:`}
        value={a.positionTitle}
      />

      <h2 className="mt-4 mb-1 text-[11pt] font-bold">
        PART I <span className="ml-6">APPLICANT’S PERSONAL DATA</span>
      </h2>
      <Line n="i" label="Name:" value={a.fullName} />
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-x-[6mm]">
        <Line n="ii" label="Staff number:" value={a.staffNo} />
        <p className="flex items-end gap-4 py-[1.2mm]">
          <span>Junior Staff: [{f.staffCategory === 'JS' ? ' ✓ ' : '   '}]</span>
          <span>Senior Staff: [{f.staffCategory !== 'JS' ? ' ✓ ' : '   '}]</span>
        </p>
      </div>
      <Line n="iii" label="Date of birth:" value={f.dob ? date(f.dob, 'long') : ''} />
      <div className="grid grid-cols-2 gap-x-[6mm]">
        <Line n="iv" label="Contact:" value={f.tel} />
        <Line label="Email:" value={f.email} />
      </div>
      <Line n="v" label="Current designation/rank:" value={f.presentRank} />
      <Line
        n="vi"
        label="Date promoted to current designation/rank:"
        value={f.prEdate ? date(f.prEdate, 'long') : ''}
      />
      <Line n="vii" label="Current salary scale and step:" value={f.salaryScale} />
      <Line n="viii" label="Highest academic/professional qualification possessed:" value={f.highestQualification} />
      <Line n="ix" label="Current department:" value={f.dept} />
      <Line n="x" label="Last department served:" value={f.lastDepartment} />
      <Block n="xi" label="Duties performed in current designation/rank" html={f.dutiesPerformed} />
      <Block n="xii" label="Justification for promotion" html={f.justification} />
      <div className="mt-2 grid grid-cols-2 gap-x-[8mm]">
        <Line
          label="Signature:"
          value={f.consentAt ? `Consented electronically (${f.consentName ?? a.fullName})` : f.signature ? 'Signed (signature on file)' : ''}
        />
        <Line label="Date:" value={f.consentAt ? date(f.consentAt, 'long') : f.subDate ? date(f.subDate, 'long') : ''} />
      </div>
      <p className="mt-2 text-[9.5pt]">
        Documents submitted: curriculum vitae{papers.length ? `; ${papers.map((p) => p.title).join('; ')}` : ''}.
      </p>

      <div className="print-break-before pt-[4mm]">
        <p className="text-center text-[10pt] font-bold">(Part II &amp; III are to be completed by head/supervisor)</p>
        <h2 className="mt-3 mb-1 text-[11pt] font-bold">
          PART II <span className="ml-6">GENERAL ASSESSMENT OF APPLICANT</span>
        </h2>
        <p className="mb-1">Please state your general assessment of the applicant</p>
        {ASSESSMENT_FIELDS.map(([key, mark, label]) => (
          <div key={key} className="print-avoid-break py-[1.2mm]">
            <p>
              {mark}. {label}:
            </p>
            <p className="ml-[6mm] min-h-[12mm] border-b border-dotted border-black pb-1 whitespace-pre-line">
              {as?.[key] ?? ''}
            </p>
          </div>
        ))}
        <div className="print-avoid-break">
          <h2 className="mt-4 mb-1 text-[11pt] font-bold">
            PART III <span className="ml-6">RECOMMENDATION</span>
          </h2>
          <p>Would you recommend applicant for promotion/upgrading to assume higher responsibility?</p>
          <p className="mt-2 ml-[6mm] flex gap-8">
            <span>Yes: [{as && as.recommend ? ' ✓ ' : '   '}]</span>
            <span>No: [{as && !as.recommend ? ' ✓ ' : '   '}]</span>
          </p>
          <div className="mt-[10mm] grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-[6mm] text-center">
            <p className="border-b border-dotted border-black pb-1 font-bold">{as?.assessorName ?? ''}</p>
            <p className="border-b border-dotted border-black pb-1 font-bold">
              {as ? date(as.updatedAt ?? as.createdAt, 'long') : ''}
            </p>
            <p className="border-b border-dotted border-black pb-1 italic">{as ? 'Signed electronically' : ''}</p>
            <p className="pt-1">Name of Head/Supervisor</p>
            <p className="pt-1">Date</p>
            <p className="pt-1">Signature &amp; Stamp</p>
          </div>
          <p className="mt-4 text-[10pt] font-bold">
            Please, do not give completed form back to applicant. Forward completed form under confidential cover to the
            Director, Directorate of Human Resource.
          </p>
        </div>
      </div>
    </div>
  )
}

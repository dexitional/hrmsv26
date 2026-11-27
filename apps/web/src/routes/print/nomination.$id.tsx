// A Staff Reward and Recognition nomination printed on the Directorate of HR's
// form: nominee (awardee), nominator, area of award, and why the nominee
// should be considered; with HR's decision once made.
//   ?from=portal  the nominator printing their own (staff portal).
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { NOMINATION_LABELS } from '#/lib/nominations'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { PrintPage } from '#/components/print/sheet'
import type { Nomination } from '#/components/nominations/nomination-view'

export const Route = createFileRoute('/print/nomination/$id')({
  validateSearch: z.object({ from: z.enum(['portal']).optional() }),
  head: () => ({ meta: [{ title: 'Staff reward and recognition nomination · UCC HRMS' }] }),
  component: PrintNomination,
})

function Line({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="print-avoid-break flex items-end gap-2 py-[1.4mm]">
      <span className="shrink-0 uppercase">{label}</span>
      <span className="min-w-0 flex-1 border-b border-dotted border-black px-1 pb-px font-bold">{value || ' '}</span>
    </div>
  )
}

function PrintNomination() {
  const { id } = Route.useParams()
  const { from } = Route.useSearch()
  const { data: n, isLoading, error } = useQuery({
    queryKey: ['print', 'nomination', id, from ?? 'admin'],
    queryFn: () => api.get<Nomination>(from === 'portal' ? `/portal/nominations/${id}` : `/nominations/${id}`),
  })
  return (
    <PrintPage
      title="Staff Reward and Recognition Nomination Form"
      subtitle={n ? `Nomination #${n.id} · ${n.year} · ${NOMINATION_LABELS[n.status]}` : undefined}
      loading={isLoading}
      error={error ? errorMessage(error) : null}
      backTo={from === 'portal' ? '/portal/forms/nominations' : '/admin/awards'}
    >
      {n && (
        <div className="text-[10.5pt] leading-snug">
          <h2 className="mt-2 mb-1 font-bold underline">NOMINEE (AWARDEE)</h2>
          <Line label="Name of nominee:" value={`${n.nomineeName} (staff no. ${n.nomineeStaffNo})`} />
          <Line label="Rank:" value={n.nomineeRank} />
          <Line label="College/Faculty/School/Section/Dept.:" value={n.nomineeUnit} />
          <Line label="Nominee’s telephone No.:" value={n.nomineePhone} />
          <Line label="E-mail:" value={n.nomineeEmail} />

          <h2 className="mt-4 mb-1 font-bold underline">NOMINATOR</h2>
          <Line label="Name:" value={`${n.nominatorName} (staff no. ${n.nominatorStaffNo})`} />
          <Line label="Rank:" value={n.nominatorRank} />
          <Line label="College/Faculty/School/Section/Dept.:" value={n.nominatorUnit} />
          <Line label="Date of nomination:" value={date(n.createdAt, 'long')} />
          <Line label="Nominator’s telephone No.:" value={n.nominatorPhone} />
          <Line label="E-mail:" value={n.nominatorEmail} />
          <Line label="Area of award:" value={n.areaTitle} />

          <p className="mt-4">Describe below why your nominee should be considered (Kindly follow the criteria, please).</p>
          <div className="mt-2 min-h-[50mm] border border-black p-[3mm]">
            <div className="report-content text-[10.5pt] !text-black [&_ol]:my-1 [&_p]:my-1 [&_ul]:my-1" dangerouslySetInnerHTML={{ __html: n.justification }} />
          </div>
          {n.attachments.length > 0 && <p className="mt-2 text-[9.5pt]">Supporting documents attached: {n.attachments.map((a) => a.title).join('; ')}.</p>}
          <p className="mt-3 text-[9.5pt] italic">Declaration confirmed electronically by {n.nominatorName} on {date(n.consentAt, 'long')}.</p>

          <div className="print-avoid-break mt-6 border-[1.5px] border-black p-[4mm]">
            <p className="text-[10.5pt] font-bold tracking-wide uppercase">For official use (Directorate of Human Resource)</p>
            <div className="mt-1 grid grid-cols-2 gap-x-[8mm] text-[10pt]">
              <Line label="Stage:" value={NOMINATION_LABELS[n.status]} />
              <Line label="Decided on:" value={n.decidedAt ? date(n.decidedAt, 'long') : ''} />
              <Line label="Award conferred:" value={n.awardTitle} />
              <Line label="Date of award:" value={n.awardedOn ? date(n.awardedOn, 'long') : ''} />
            </div>
            <Line label="Remark:" value={n.hrRemark} />
            <div className="mt-[8mm] grid grid-cols-2 gap-x-[10mm] text-[9.5pt]">
              <p className="border-t border-black pt-1">Reviewed by{n.decidedByName ? `: ${n.decidedByName}` : ''}</p>
              <p className="border-t border-black pt-1">Director, Human Resource (signature and date)</p>
            </div>
          </div>
        </div>
      )}
    </PrintPage>
  )
}

// An accommodation application printed on the University's form for the
// category (Senior Members or Senior Staff), filled in: particulars, each head
// with its rule and the points (claimed, and HR's assessment once made), the
// bungalows/flats in order of preference, the signature, and HR's decision.
// Senior members' forms carry the status point table overleaf.
//   ?from=portal  the staff member printing their own (staff portal).
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { APARTMENT_LABELS, CATEGORY_INFO, DUTY_LABELS, SM_STATUS, SS_STATUS, STATUS_LABELS } from '#/lib/accommodation'
import type { ApartmentType } from '#/lib/accommodation'
import type { Points } from '#/lib/accommodation'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { PrintPage } from '#/components/print/sheet'
import { presentLabel } from '#/components/accommodation/application-view'
import type { Application } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/print/accommodation/$id')({
  validateSearch: z.object({ from: z.enum(['portal']).optional() }),
  head: () => ({ meta: [{ title: 'Application for accommodation · UCC HRMS' }] }),
  component: PrintAccommodation,
})

function PrintAccommodation() {
  const { id } = Route.useParams()
  const { from } = Route.useSearch()
  const endpoint = from === 'portal' ? `/portal/accommodation/${id}` : `/accommodation/${id}`
  const { data: a, isLoading, error } = useQuery({ queryKey: ['print', 'accommodation', id, from ?? 'admin'], queryFn: () => api.get<Application>(endpoint) })
  const info = a ? CATEGORY_INFO[a.category] : null
  return (
    <PrintPage
      title={info ? info.form : 'Application for accommodation'}
      subtitle={a ? `Application #${a.id} · ${STATUS_LABELS[a.status]}` : undefined}
      loading={isLoading}
      error={error ? errorMessage(error) : null}
      backTo={from === 'portal' ? '/portal/forms/accommodation' : '/admin/accommodation'}
    >
      {a && (a.category === 'SM' ? <SeniorMembersForm a={a} /> : <SeniorStaffForm a={a} />)}
    </PrintPage>
  )
}

// ---------------------------------------------------------------- Pieces

/** A label and its value on a dotted line, as on the paper form. */
function Line({ label, value, n }: { label: string; value: React.ReactNode; n?: string }) {
  return (
    <div className="flex items-end gap-2 py-[1.2mm]">
      {n && <span className="w-[6mm] shrink-0 font-bold">{n}.</span>}
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 flex-1 border-b border-dotted border-black px-1 pb-px font-bold">{value || ' '}</span>
    </div>
  )
}

type Head = { key: keyof Points | null; title: string; body: React.ReactNode }

/** The heads with their rules on the left and the points boxed on the right. */
function PointsTable({ heads, a }: { heads: Array<Head>; a: Application }) {
  const assessed = a.assessedPoints
  const val = (p: Points | null, k: keyof Points | null) => (p && k ? p[k] : null)
  return (
    <table className="mt-3 text-[10.5pt]">
      <thead>
        <tr>
          <th className="cell text-left font-bold">Head</th>
          <th className="cell w-[20mm] text-center font-bold">Claimed</th>
          <th className="cell w-[22mm] text-center font-bold">Assessed</th>
        </tr>
      </thead>
      <tbody>
        {heads.map((h) => (
          <tr key={h.title} className="print-avoid-break">
            <td className="cell">
              <p className="font-bold underline">{h.title}</p>
              <div className="mt-0.5 text-[10pt]">{h.body}</div>
            </td>
            <td className="cell text-center align-middle text-[11pt] font-bold">{val(a.claimedPoints, h.key) ?? '—'}</td>
            <td className="cell text-center align-middle text-[11pt] font-bold">{assessed ? val(assessed, h.key) : ''}</td>
          </tr>
        ))}
        <tr>
          <td className="cell text-right font-bold">TOTAL</td>
          <td className="cell text-center text-[12pt] font-bold">{a.claimedPoints.total}</td>
          <td className="cell text-center text-[12pt] font-bold">{assessed ? assessed.total : ''}</td>
        </tr>
      </tbody>
    </table>
  )
}

const Claim = ({ children }: { children: React.ReactNode }) => <p className="mt-1 text-[9.5pt] italic">Applicant: {children}</p>

function Preferences({ a, heading }: { a: Application; heading: string }) {
  const info = CATEGORY_INFO[a.category]
  return (
    <div className="print-avoid-break mt-4">
      <p className="font-bold underline">{heading}</p>
      <p className="mt-1 text-[10pt]">
        It is assumed that the applicant is willing to occupy, in order of preference, any bungalow/flat whose number he/she writes down and that he/she is <b>NOT WILLING</b> to
        occupy any bungalow/flat whose number he/she does not write down.
      </p>
      <div className={`mt-2 grid ${a.category === 'SM' ? 'grid-cols-3' : 'grid-cols-2'} gap-x-[6mm]`}>
        {Array.from({ length: info.maxPreferences }, (_, i) => (
          <Line key={i} label={a.category === 'SM' ? `(${info.marks[i]})` : `${info.marks[i]}.`} value={a.preferences[i]} />
        ))}
      </div>
    </div>
  )
}

function Signature({ a }: { a: Application }) {
  return (
    <div className="print-avoid-break mt-4 grid grid-cols-2 gap-x-[10mm]">
      <Line label="Date:" value={date(a.appliedAt, 'long')} />
      <Line label="Signature:" value={<span className="italic">{a.signedName} (signed electronically)</span>} />
    </div>
  )
}

function OfficialUse({ a }: { a: Application }) {
  const al = a.allocation
  const money = (n: number | null) => (n === null || n === undefined ? '' : `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2 })}`)
  return (
    <div className="print-avoid-break mt-6 border-[1.5px] border-black p-[4mm]">
      <p className="text-[10.5pt] font-bold tracking-wide uppercase">For official use (Directorate of Human Resource)</p>
      <div className="mt-1 grid grid-cols-2 gap-x-[8mm] text-[10pt]">
        <Line label="Points assessed:" value={a.assessedPoints ? String(a.assessedPoints.total) : ''} />
        <Line label="Stage:" value={STATUS_LABELS[a.status]} />
      </div>
      {al && (
        <div className="mt-2 border border-black p-[3mm]">
          <p className="text-[10pt] font-bold">Apartment allocated</p>
          <div className="grid grid-cols-2 gap-x-[8mm] text-[10pt]">
            <Line label="Kind:" value={al.type ? APARTMENT_LABELS[al.type as ApartmentType] : ''} />
            <Line label="Number:" value={al.house} />
            <Line label="Block / building:" value={al.block} />
            <Line label="Bedrooms:" value={al.bedrooms ?? ''} />
            <Line label="Location / estate:" value={al.location} />
            <Line label="Monthly rent / deduction:" value={money(al.rent)} />
            <Line label="Allocated on:" value={date(al.allocatedOn, 'long')} />
            <Line label="Take it up by:" value={al.occupyBy ? date(al.occupyBy, 'long') : ''} />
          </div>
          {al.notes && <Line label="Conditions / notes:" value={al.notes} />}
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-[8mm] text-[10pt]">
        <Line label="Assessed on:" value={a.assessedAt ? date(a.assessedAt, 'long') : ''} />
        {!al && <Line label="Bungalow/flat allocated:" value="" />}
      </div>
      <Line label="Remark:" value={a.hrRemark} />
      <div className="mt-[8mm] grid grid-cols-2 gap-x-[10mm] text-[9.5pt]">
        <p className="border-t border-black pt-1">Assessed by{a.assessedByName ? `: ${a.assessedByName}` : ''}</p>
        <p className="border-t border-black pt-1">Approved (signature and date)</p>
      </div>
    </div>
  )
}

const Joint = ({ a }: { a: Application }) => (
  <p className="mt-3 text-[10pt] font-bold">
    Note: A married couple within the same staff category may apply together using one application form.
    {a.spouseStaffNo && <span className="font-normal"> Joint application with spouse: {a.spouseName} (staff no. {a.spouseStaffNo}).</span>}
  </p>
)

// ---------------------------------------------------------------- Senior members

function SeniorMembersForm({ a }: { a: Application }) {
  const stayed = a.presentType !== 'NONE'
  return (
    <div className="text-[10.5pt] leading-snug">
      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-x-[6mm]">
        <Line label="Name" value={a.fullName} />
        <Line label="Staff No." value={a.staffNo} />
        <Line label="Dept." value={a.unitName} />
        <Line label="Mobile No." value={a.phone} />
      </div>
      <Line label="Date of taking up University appointment" value={date(a.appointDate, 'long')} />
      <Line label="Present University Bungalow/Flat No. (if any):" value={a.presentHouse} />
      <Line label="Date of occupation of present University accommodation" value={stayed ? date(a.occupiedSince, 'long') : ''} />
      <div className="grid grid-cols-2 gap-x-[6mm]">
        <Line label="Date of proceeding on study leave From:" value={a.studyFrom ? date(a.studyFrom) : ''} />
        <Line label="To" value={a.studyTo ? date(a.studyTo) : ''} />
      </div>

      <PointsTable
        a={a}
        heads={[
          { key: 'status', title: 'A. Status Points', body: <>(See overleaf for points.){a.statusRank && <Claim>{a.statusRank}</Claim>}</> },
          {
            key: 'service',
            title: 'B. Service Points',
            body: (
              <ol className="list-[lower-roman] pl-[6mm]">
                <li>Applicants will receive 1 point for every month of service to the University.</li>
                <li>An approved study leave period with pay earns 1 point every three months. “Approved Study Leave period” stated here is two or three years depending on the nature of the course.</li>
              </ol>
            ),
          },
          {
            key: 'accommodation',
            title: 'C. Present Accommodation',
            body: (
              <>
                <ol className="list-[lower-roman] pl-[6mm]">
                  <li>Applicants occupying University bungalows/flats off the campus will receive 1 point for every 3 months of stay off campus.</li>
                  <li>Applicants occupying University bungalows/flats on campus at the time of application will receive 1 point for every 6 months of stay on campus.</li>
                  <li>Occupants of temporary University accommodation will receive 1 point for every 2 months of stay in the temporary accommodation.</li>
                  <li>
                    Applicants <b>NOT</b> accommodated by the University will receive 1 point for every month of service within the University.
                  </li>
                </ol>
                <Claim>{presentLabel(a)}</Claim>
              </>
            ),
          },
          {
            key: 'family',
            title: 'D. Family Points',
            body: (
              <>
                A married couple will receive: (a) two points for marriage; (b) one point for each child up to a maximum of five.
                <Claim>
                  {a.married ? 'married' : 'not married'}, {a.children} {a.children === 1 ? 'child' : 'children'}
                </Claim>
              </>
            ),
          },
          {
            key: 'duty',
            title: 'E. Duty Points',
            body: (
              <>
                Applicants performing special duties (Provosts/Deans/Heads of Departments) will receive 3 points if they have been at post for more than one year.
                {a.dutyPost && (
                  <Claim>
                    {DUTY_LABELS[a.dutyPost as keyof typeof DUTY_LABELS] ?? a.dutyPost} since {date(a.dutySince, 'long')}
                  </Claim>
                )}
              </>
            ),
          },
        ]}
      />
      <Joint a={a} />
      <Preferences a={a} heading="F. Bungalow/Flat applied for in order of preference" />
      <Signature a={a} />
      <OfficialUse a={a} />

      <div className="print-break-before pt-[6mm]">
        <h2 className="mb-3 text-center text-[11.5pt] font-bold uppercase">Status point</h2>
        <table className="text-[10.5pt]">
          <tbody>
            {SM_STATUS.map((s) => {
              const mine = s.rank === a.statusRank
              return (
                <tr key={s.rank} className={mine ? 'font-bold' : ''}>
                  <td className="py-[0.6mm]">
                    {s.rank}
                    {mine && <span className="ml-2 text-[9pt]">◀ applicant’s rank</span>}
                  </td>
                  <td className="w-[30mm] border-b border-dotted border-black" />
                  <td className="w-[15mm] py-[0.6mm] text-right">{s.points}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Senior staff

function SeniorStaffForm({ a }: { a: Application }) {
  return (
    <div className="text-[10.5pt] leading-snug">
      <Line n="1" label="Name" value={a.fullName} />
      <Line n="2" label="Current designation" value={a.designation} />
      <Line n="3" label="Date of appointment" value={date(a.appointDate, 'long')} />
      <Line n="4" label="Department/Section" value={a.unitName} />
      <Line n="5" label="Mobile/Telephone No:" value={a.phone} />
      <Line n="6" label="Present University accommodation (if any)" value={a.presentType === 'NONE' ? '' : [presentLabel(a), a.presentHouse].filter(Boolean).join(' · ')} />

      <PointsTable
        a={a}
        heads={[
          {
            key: 'status',
            title: '7. Status Points',
            body: (
              <>
                <ol className="list-[lower-alpha] pl-[6mm]">
                  {SS_STATUS.map((s) => (
                    <li key={s.rank} className={s.rank === a.statusRank ? 'font-bold' : ''}>
                      {s.rank} ({s.points} points){s.rank === a.statusRank ? ' ◀' : ''}
                    </li>
                  ))}
                </ol>
                {a.statusRank && <Claim>{a.statusRank}</Claim>}
              </>
            ),
          },
          { key: 'service', title: '8. Service Points', body: 'An applicant will receive 2 points for each year of service to the University.' },
          {
            key: 'family',
            title: '9. Family Points',
            body: (
              <>
                <ol className="list-[lower-roman] pl-[6mm]">
                  <li>Two points for marriage.</li>
                  <li>One point for each child or registered ward up to five.</li>
                </ol>
                <Claim>
                  {a.married ? 'married' : 'not married'}, {a.children} {a.children === 1 ? 'child/ward' : 'children/wards'}
                </Claim>
              </>
            ),
          },
          {
            key: 'accommodation',
            title: '10. Present Accommodation',
            body: (
              <>
                <ol className="list-[lower-roman] pl-[6mm]">
                  <li>Senior Staff living in University accommodation and applying for other University accommodation will receive 2 points for every 3 months of service to the University.</li>
                  <li>
                    Senior Staff staying in Junior staff bungalow/flat and Senior Staff <b>NOT</b> Accommodated by the University will receive 1 point for each month of service to the University.
                  </li>
                </ol>
                <Claim>{presentLabel(a)}</Claim>
              </>
            ),
          },
        ]}
      />
      <Joint a={a} />
      <Preferences a={a} heading="11. Bungalow/Flat applied for in order of preference" />
      <Signature a={a} />
      <OfficialUse a={a} />
    </div>
  )
}

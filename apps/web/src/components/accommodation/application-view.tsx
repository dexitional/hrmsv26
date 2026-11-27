// An accommodation application as the staff portal and the admin show it.
import { BedDouble, CalendarCheck, CalendarClock, Home, KeyRound, MapPin, Wallet } from 'lucide-react'
import { APARTMENT_LABELS, CATEGORY_INFO, DUTY_LABELS, POINT_HEADS, PRESENT_OPTIONS, STATUS_LABELS, STATUS_TONES } from '#/lib/accommodation'
import type { AccommodationCategory, AccommodationStatus, Allocation, ApartmentType, Points } from '#/lib/accommodation'
import { date } from '#/lib/format'
import { Badge } from '#/components/ui/badge'
import { DetailList } from '#/components/admin/page'

export type Application = Record<string, any> & {
  id: number
  category: AccommodationCategory
  status: AccommodationStatus
  preferences: Array<string>
  claimedPoints: Points
  assessedPoints: Points | null
  points: number
  allocation: Allocation | null
}

/** The staff portal's accommodation query (applications, form and pre-fill). */
export const ACCOMMODATION_KEY = ['portal', 'accommodation']
export type AccommodationHomeData = {
  category: AccommodationCategory | null
  particulars: Record<string, any>
  suggested: Record<string, any>
  applications: Array<Application>
}

export function AccommodationStatusBadge({ status }: { status: AccommodationStatus }) {
  return <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{STATUS_LABELS[status] ?? status}</Badge>
}

export const presentLabel = (a: { category: AccommodationCategory; presentType?: unknown }) =>
  PRESENT_OPTIONS[a.category]?.find((o) => o.value === a.presentType)?.label ?? String(a.presentType ?? '—')

function Panel({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-white">
      <div className="flex items-center justify-between gap-3 border-b bg-slate-50/70 px-5 py-3">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        {aside}
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

const cedi = (n: number) => `GH₵ ${n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The apartment allocated, for the staff member and HR alike. */
export function AllocationCard({ a, compact }: { a: { allocation: Allocation | null; hrRemark?: string | null }; compact?: boolean }) {
  const al = a.allocation
  if (!al) return null
  const kind = al.type ? APARTMENT_LABELS[al.type as ApartmentType] : 'Accommodation'
  const facts: Array<[typeof MapPin, string, React.ReactNode]> = [
    [MapPin, 'Location', [al.block, al.location].filter(Boolean).join(', ') || '—'],
    [BedDouble, 'Bedrooms', al.bedrooms ?? '—'],
    [CalendarCheck, 'Allocated on', date(al.allocatedOn, 'long')],
    [CalendarClock, 'Take it up by', al.occupyBy ? date(al.occupyBy, 'long') : '—'],
    [Wallet, 'Monthly rent / deduction', al.rent !== null && al.rent !== undefined ? cedi(al.rent) : '—'],
  ]
  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-[0_0_0_4px_rgb(16_185_129/0.06)]">
      <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
          <KeyRound className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">Accommodation allocated</p>
          <p className="text-lg leading-tight font-extrabold text-slate-900">
            {kind} {al.house}
          </p>
        </div>
      </div>
      <dl className={`grid gap-px border-t border-emerald-100 bg-emerald-100 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-3 xl:grid-cols-5'}`}>
        {facts.map(([Icon, label, value]) => (
          <div key={label} className="bg-white px-5 py-3">
            <dt className="flex items-center gap-1.5 text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">
              <Icon className="size-3.5" /> {label}
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
      {(al.notes || a.hrRemark) && (
        <div className="space-y-1 border-t border-emerald-100 px-5 py-3 text-sm text-slate-700">
          {al.notes && (
            <p>
              <span className="font-semibold">Conditions / notes: </span>
              {al.notes}
            </p>
          )}
          {a.hrRemark && (
            <p>
              <span className="font-semibold">HR remark: </span>
              {a.hrRemark}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export function ApplicationDetails({ a }: { a: Application }) {
  const sm = a.category === 'SM'
  const marks = CATEGORY_INFO[a.category].marks
  return (
    <div className="space-y-5">
      <AllocationCard a={a} />
      <Panel title="Particulars">
        <DetailList
          columns={3}
          items={[
            ['Name', a.fullName],
            ['Staff number', a.staffNo],
            [sm ? 'Department' : 'Department / section', a.unitName],
            [sm ? 'Rank' : 'Current designation', a.designation],
            ['Mobile', a.phone],
            [sm ? 'Took up University appointment' : 'Date of appointment', date(a.appointDate)],
          ]}
        />
      </Panel>

      <Panel title="Claims">
        <DetailList
          columns={2}
          items={[
            ['Status (rank on the form)', a.statusRank || 'Not chosen'],
            ['Present accommodation', presentLabel(a)],
            ['Present bungalow/flat', a.presentHouse],
            ['Occupied since', date(a.occupiedSince)],
            ...(sm ? ([['Study leave', a.studyFrom ? `${date(a.studyFrom)} to ${date(a.studyTo)}` : 'None']] as Array<[string, React.ReactNode]>) : []),
            ['Married', a.married ? 'Yes' : 'No'],
            [sm ? 'Children' : 'Children or registered wards', a.children],
            ['Joint application with spouse', a.spouseStaffNo ? `${a.spouseName ?? ''} (${a.spouseStaffNo})` : 'No'],
            ...(sm
              ? ([['Special duties', a.dutyPost ? `${DUTY_LABELS[a.dutyPost as keyof typeof DUTY_LABELS] ?? a.dutyPost} since ${date(a.dutySince)}` : 'None']] as Array<[string, React.ReactNode]>)
              : []),
          ]}
        />
      </Panel>

      <Panel title={`${sm ? 'F' : '11'}. Bungalow/flat applied for, in order of preference`}>
        {a.preferences.length ? (
          <ol className="grid gap-2 sm:grid-cols-3">
            {a.preferences.map((p, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-xl border bg-slate-50/50 px-3 py-2 text-sm">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono text-[0.7rem] font-bold text-primary">{marks[i]}</span>
                <Home className="size-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 font-medium break-words text-slate-800">{p}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">None given.</p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          The applicant is taken to be willing to occupy any bungalow/flat listed, in this order, and NOT willing to occupy any not listed.
        </p>
      </Panel>

      <PointsPanel a={a} />

      <Panel title="Declaration">
        <p className="text-sm text-slate-700">
          Signed electronically by <b>{a.signedName}</b> on {date(a.appliedAt, 'long')}.
        </p>
      </Panel>
    </div>
  )
}

export function PointsPanel({ a }: { a: Application }) {
  const heads = POINT_HEADS[a.category]
  const assessed = a.assessedPoints
  return (
    <Panel
      title="Points"
      aside={
        <span className="rounded-full bg-primary px-3 py-1 font-mono text-xs font-bold text-white">
          {a.points} {assessed ? 'assessed' : 'claimed'}
        </span>
      }
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="eyebrow pb-2 font-medium">Head</th>
            <th className="eyebrow pb-2 text-right font-medium">Claimed</th>
            <th className="eyebrow pb-2 text-right font-medium">Assessed by HR</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {heads.map((h) => (
            <tr key={h.key}>
              <td className="py-2 text-slate-700">{h.label}</td>
              <td className="py-2 text-right font-mono">{a.claimedPoints?.[h.key] ?? 0}</td>
              <td className="py-2 text-right font-mono">{assessed ? assessed[h.key] : '—'}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td className="py-2">Total</td>
            <td className="py-2 text-right font-mono">{a.claimedPoints?.total ?? 0}</td>
            <td className="py-2 text-right font-mono">{assessed ? assessed.total : '—'}</td>
          </tr>
        </tbody>
      </table>
      {(a.hrRemark || a.assessedAt) && !a.allocation && (
        <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
          {a.hrRemark && <p>HR remark: {a.hrRemark}</p>}
          {a.assessedAt && (
            <p className="mt-1 text-xs opacity-80">
              {a.assessedByName ? `By ${a.assessedByName}, ` : ''}
              {date(a.assessedAt, 'long')}
            </p>
          )}
        </div>
      )}
    </Panel>
  )
}

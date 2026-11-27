// A Staff Reward and Recognition nomination as the staff portal and the admin show it.
import { Award, FileText } from 'lucide-react'
import { NOMINATION_LABELS, NOMINATION_TONES } from '#/lib/nominations'
import type { NominationStatus } from '#/lib/nominations'
import { date } from '#/lib/format'
import { Badge } from '#/components/ui/badge'
import { DetailList } from '#/components/admin/page'

export type Nomination = Record<string, any> & { id: number; status: NominationStatus; attachments: Array<{ title: string; file: string }> }

/** The staff portal's nominations query (my nominations, the areas of award, my particulars). */
export const NOMINATIONS_KEY = ['portal', 'nominations']

export function NominationStatusBadge({ status }: { status: NominationStatus }) {
  return <Badge tone={NOMINATION_TONES[status] ?? 'neutral'}>{NOMINATION_LABELS[status] ?? status}</Badge>
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-white">
      <h2 className="border-b bg-slate-50/70 px-5 py-3 text-sm font-bold text-slate-900">{title}</h2>
      <div className="p-5">{children}</div>
    </section>
  )
}

export function NominationView({ n, fileHref }: { n: Nomination; fileHref: (path: string) => string }) {
  return (
    <div className="space-y-5">
      {n.status === 'AWARDED' && (
        <section className="flex items-center gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white px-5 py-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Award className="size-6" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">Awarded</p>
            <p className="text-lg font-extrabold text-slate-900">{n.awardTitle}</p>
            <p className="text-sm text-slate-600">{date(n.awardedOn, 'long')}</p>
          </div>
        </section>
      )}
      <Panel title="Nominee (awardee)">
        <DetailList
          columns={3}
          items={[
            ['Name of nominee', `${n.nomineeName} (${n.nomineeStaffNo})`],
            ['Rank', n.nomineeRank],
            ['College / faculty / school / section / dept.', n.nomineeUnit],
            ['Nominee’s telephone', n.nomineePhone],
            ['E-mail', n.nomineeEmail],
          ]}
        />
      </Panel>
      <Panel title="Nominator">
        <DetailList
          columns={3}
          items={[
            ['Name', `${n.nominatorName} (${n.nominatorStaffNo})`],
            ['Rank', n.nominatorRank],
            ['College / faculty / school / section / dept.', n.nominatorUnit],
            ['Date of nomination', date(n.createdAt, 'long')],
            ['Nominator’s telephone', n.nominatorPhone],
            ['E-mail', n.nominatorEmail],
          ]}
        />
      </Panel>
      <Panel title={`Area of award: ${n.areaTitle}`}>
        {n.areaCriteria && (
          <div className="mb-4 rounded-xl bg-secondary-light/50 px-4 py-3 text-sm text-slate-700">
            <p className="mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">Criteria</p>
            <p className="whitespace-pre-line">{n.areaCriteria}</p>
          </div>
        )}
        <p className="mb-2 text-sm font-semibold text-slate-800">Why the nominee should be considered</p>
        <div
          className="prose-sm max-w-none text-sm text-slate-700 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: n.justification }}
        />
        {n.attachments.length > 0 && (
          <div className="mt-4 border-t pt-4">
            <p className="mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">Supporting documents</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {n.attachments.map((a, i) => (
                <li key={i}>
                  <a href={fileHref(a.file)} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm text-primary hover:bg-slate-50">
                    <FileText className="size-4 shrink-0" /> <span className="truncate">{a.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
      <p className="px-1 text-xs text-muted-foreground">
        Declaration confirmed electronically by {n.nominatorName} on {date(n.consentAt, 'long')}.
      </p>
    </div>
  )
}

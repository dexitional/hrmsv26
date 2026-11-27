// Forms → Award nomination (staff portal): nominate a colleague for Staff
// Reward and Recognition, and follow the nominations you have made.
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Award, Info, Plus } from 'lucide-react'
import { api } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { DataTable } from '#/components/admin/data-table'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { NOMINATIONS_KEY, NominationStatusBadge } from '#/components/nominations/nomination-view'
import type { Nomination } from '#/components/nominations/nomination-view'

export const Route = createFileRoute('/portal/forms/nominations/')({
  head: () => ({ meta: [{ title: 'Award nomination · Staff portal · UCC HRMS' }] }),
  component: NominationsHome,
})

export type NominationsData = { nominations: Array<Nomination>; areas: Array<Record<string, any>>; nominator: Record<string, any> }

function NominationsHome() {
  const { data, isLoading } = useQuery({ queryKey: NOMINATIONS_KEY, queryFn: () => api.get<NominationsData>('/portal/nominations') })
  if (isLoading || !data) return <CardSkeleton />
  return (
    <>
      <PageHeader
        eyebrow="Forms"
        title="Award nomination"
        description="Nominate a colleague for Staff Reward and Recognition. Your nomination goes to the Directorate of Human Resource; the nominee does not see it."
        actions={
          <Button asChild>
            <Link to="/portal/forms/nominations/new">
              <Plus /> Nominate a colleague
            </Link>
          </Button>
        }
      />
      <div className="space-y-6">
        {data.areas.length > 0 && (
          <Card>
            <CardBody>
              <p className="eyebrow mb-3">Areas of award open for nomination</p>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.areas.map((a) => (
                  <li key={a.id} className="rounded-xl border bg-slate-50/50 p-3.5">
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Award className="size-4 text-amber-600" /> {a.title}
                    </p>
                    {a.criteria && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{a.criteria}</p>}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
        {data.areas.length === 0 && (
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" /> The Directorate of Human Resource has not listed areas of award yet. You can still nominate, stating the area yourself.
          </p>
        )}
        <div>
          <p className="eyebrow mb-3">Nominations I have made</p>
          <DataTable
            rows={data.nominations}
            rowLink={(n) => ({ to: '/portal/forms/nominations/$id', params: { id: String(n.id) } })}
            empty={<EmptyState icon={Award} title="No nominations yet" description="Colleagues you nominate are listed here." />}
            columns={[
              { header: 'No.', cell: (n) => <span className="font-mono text-xs">#{n.id}</span> },
              { header: 'Nominee', cell: (n) => <span className="text-sm font-medium text-slate-800">{n.nomineeName}</span> },
              { header: 'Area of award', cell: (n) => <span className="text-xs">{n.areaTitle}</span> },
              { header: 'Nominated', cell: (n) => <span className="text-xs whitespace-nowrap">{date(n.createdAt)}</span> },
              { header: 'Status', cell: (n) => <NominationStatusBadge status={n.status} /> },
            ]}
          />
        </div>
      </div>
    </>
  )
}

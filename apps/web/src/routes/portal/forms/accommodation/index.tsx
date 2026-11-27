// Forms → Accommodation (staff portal): the staff member's accommodation
// applications, and the way to apply on the form for their category.
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, FileText, House, Info, Plus } from 'lucide-react'
import { CATEGORY_INFO, OPEN, allocationSummary } from '#/lib/accommodation'
import { api } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { DataTable } from '#/components/admin/data-table'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { ACCOMMODATION_KEY, AccommodationStatusBadge, AllocationCard } from '#/components/accommodation/application-view'
import type { AccommodationHomeData } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/portal/forms/accommodation/')({
  head: () => ({ meta: [{ title: 'Accommodation · Staff portal · UCC HRMS' }] }),
  component: AccommodationHome,
})

function AccommodationHome() {
  const { data, isLoading } = useQuery({ queryKey: ACCOMMODATION_KEY, queryFn: () => api.get<AccommodationHomeData>('/portal/accommodation') })
  if (isLoading || !data) return <CardSkeleton />
  const open = data.applications.find((a) => OPEN.includes(a.status))
  // The latest allocation, shown in full.
  const allocated = data.applications.find((a) => a.status === 'ALLOCATED' && a.allocation)
  const info = data.category ? CATEGORY_INFO[data.category] : null
  return (
    <>
      <PageHeader
        eyebrow="Forms"
        title="Accommodation"
        description="Apply for a University bungalow or flat. Points are worked out from the form’s rules as you fill it; the Directorate of Human Resource checks them and decides."
        actions={
          info &&
          !open && (
            <Button asChild>
              <Link to="/portal/forms/accommodation/apply">
                <Plus /> Apply for accommodation
              </Link>
            </Button>
          )
        }
      />

      {!info ? (
        <EmptyState
          icon={Info}
          title="No accommodation form for your category"
          description="The University’s accommodation forms are for senior members and senior staff. Contact the Directorate of Human Resource about accommodation."
        />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardBody className="flex flex-wrap items-center gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <FileText className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{info.form}</p>
                <p className="text-sm text-muted-foreground">
                  Your form, as one of the {info.label.toLowerCase()}. A married couple in the same staff category may apply together on one form.
                </p>
              </div>
            </CardBody>
          </Card>

          {allocated && (
            <div className="space-y-2">
              <AllocationCard a={allocated} />
              <Link
                to="/portal/forms/accommodation/$id"
                params={{ id: String(allocated.id) }}
                className="inline-flex items-center gap-1 px-1 text-xs font-medium text-primary hover:underline"
              >
                From application #{allocated.id} <ArrowRight className="size-3" />
              </Link>
            </div>
          )}

          {open && (
            <Card className="border-primary/30">
              <CardBody className="flex flex-wrap items-center gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
                  <House className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                    Application #{open.id} <AccommodationStatusBadge status={open.status} />
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Applied {date(open.appliedAt, 'long')} · {open.points} points {open.assessedPoints ? 'assessed' : 'claimed'} ·{' '}
                    {open.status === 'SUBMITTED' ? 'you can still change or withdraw it' : 'with the Directorate of Human Resource'}
                  </p>
                </div>
                <Button asChild variant="outline">
                  <Link to="/portal/forms/accommodation/$id" params={{ id: String(open.id) }}>
                    Open <ArrowRight />
                  </Link>
                </Button>
              </CardBody>
            </Card>
          )}

          <div>
            <p className="eyebrow mb-3">My applications</p>
            <DataTable
              rows={data.applications}
              rowLink={(a) => ({ to: '/portal/forms/accommodation/$id', params: { id: String(a.id) } })}
              empty={<EmptyState icon={House} title="No applications yet" description="Your accommodation applications will be listed here." />}
              columns={[
                { header: 'No.', cell: (a) => <span className="font-mono text-xs">#{a.id}</span> },
                { header: 'Applied', cell: (a) => <span className="text-xs whitespace-nowrap">{date(a.appliedAt)}</span> },
                { header: 'First choice', cell: (a) => <span className="text-xs">{a.preferences[0] ?? '—'}</span> },
                { header: 'Points', align: 'right', cell: (a) => <span className="font-mono text-xs font-semibold">{a.points}</span> },
                { header: 'Status', cell: (a) => <AccommodationStatusBadge status={a.status} /> },
                { header: 'Allocated', cell: (a) => <span className="text-xs">{allocationSummary(a.allocation) || '—'}</span> },
              ]}
            />
          </div>
        </div>
      )}
    </>
  )
}

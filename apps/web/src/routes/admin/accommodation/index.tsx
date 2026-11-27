// Modules → Accommodation: applications for University bungalows and flats,
// ranked by points (HR's assessed total, or the claimed one until assessed).
import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { House, Printer } from 'lucide-react'
import { ACCOMMODATION_STATUSES, CATEGORY_INFO, STATUS_LABELS, allocationSummary } from '#/lib/accommodation'
import { api } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { date } from '#/lib/format'
import { DataTable, FilterSelect, Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { RowActions } from '#/components/admin/row-actions'
import { StatusTabs } from '#/components/admin/status-tabs'
import { AccommodationStatusBadge, presentLabel } from '#/components/accommodation/application-view'
import type { Application } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/admin/accommodation/')({
  validateSearch: z.object({ status: z.string().optional(), category: z.enum(['SM', 'SS']).optional() }),
  component: AccommodationPage,
})

function AccommodationPage() {
  const { status = '', category = '' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [q, setQ] = useState('')
  const [year, setYear] = useState('')
  const [page, setPage] = useState(1)
  const years = useQuery({ queryKey: ['accommodation-years'], queryFn: () => api.get<Array<number>>('/accommodation/years'), staleTime: 300_000 })
  const { data, isLoading } = useQuery({
    queryKey: ['accommodation', { q, year, page, status, category }],
    queryFn: () => api.get<Page<Application> & { counts: Array<{ status: string; count: number }> }>('/accommodation', { q, year, page, status, category }),
    placeholderData: keepPreviousData,
  })
  const offset = data ? (data.page - 1) * data.pageSize : 0
  return (
    <>
      <PageHeader
        eyebrow="Modules"
        title="Accommodation"
        description="Applications for University bungalows and flats from senior members and senior staff, ranked by points. Check each applicant’s points, then allocate."
      />
      <StatusTabs
        value={status}
        onChange={(s) => (navigate({ search: (p) => ({ ...p, status: s || undefined }) }), setPage(1))}
        options={ACCOMMODATION_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        counts={data?.counts}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Name, staff number, unit or bungalow…" />
        <FilterSelect
          label="Category"
          value={category}
          onChange={(v) => (navigate({ search: (p) => ({ ...p, category: (v || undefined) as 'SM' | undefined }) }), setPage(1))}
          options={(['SM', 'SS'] as const).map((c) => ({ value: c, label: CATEGORY_INFO[c].label }))}
        />
        <FilterSelect label="Year" value={year} onChange={(v) => (setYear(v), setPage(1))} options={(years.data ?? []).map((y) => ({ value: String(y), label: String(y) }))} />
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data.map((a, i) => ({ ...a, rank: offset + i + 1 }) as Application & { rank: number })}
        rowLink={(a) => ({ to: '/admin/accommodation/$id', params: { id: String(a.id) } })}
        empty={<EmptyState icon={House} title="No applications found" description="Applications made in the staff portal (Forms → Accommodation) appear here." />}
        columns={[
          { header: '#', cell: (a) => <span className="font-mono text-xs text-muted-foreground">{a.rank}</span> },
          { header: 'Applicant', cell: (a) => <StaffCell staffNo={a.staffNo} name={a.fullName} sub={[a.designation, a.unitName].filter(Boolean).join(' · ')} /> },
          { header: 'Category', cell: (a) => <span className="text-xs whitespace-nowrap">{CATEGORY_INFO[a.category]?.label}</span> },
          { header: 'Present accommodation', cell: (a) => <span className="block max-w-48 truncate text-xs">{presentLabel(a)}</span> },
          { header: 'First choice', cell: (a) => <span className="text-xs">{a.preferences[0] ?? '—'}</span> },
          {
            header: 'Points',
            align: 'right',
            cell: (a) => (
              <span className="inline-flex items-baseline gap-1 font-mono text-sm font-bold">
                {a.points}
                <span className="text-[0.6rem] font-normal text-muted-foreground uppercase">{a.assessedPoints ? 'HR' : 'claimed'}</span>
              </span>
            ),
          },
          { header: 'Applied', cell: (a) => <span className="text-xs whitespace-nowrap">{date(a.appliedAt)}</span> },
          {
            header: 'Status',
            cell: (a) => (
              <span className="flex flex-col items-start gap-1">
                <AccommodationStatusBadge status={a.status} />
                {a.allocation && <span className="max-w-44 truncate text-[0.7rem] text-emerald-700">{allocationSummary(a.allocation)}</span>}
              </span>
            ),
          },
          {
            header: '',
            align: 'right',
            cell: (a) => <RowActions actions={[{ label: 'Print application', icon: Printer, onSelect: () => window.open(`/print/accommodation/${a.id}`, '_blank') }]} />,
          },
        ]}
      />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

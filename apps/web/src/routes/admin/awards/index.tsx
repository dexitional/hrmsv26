// Modules → Awards: Staff Reward and Recognition. Nominations from the staff
// portal, the nominees they name (with how many nominations each), and the
// areas of award with the criteria nominators follow.
import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { Award, Pencil, Plus, Printer, Tags, Trophy, Users } from 'lucide-react'
import { ELIGIBLE, ELIGIBLE_LABELS, NOMINATION_LABELS, NOMINATION_STATUSES } from '#/lib/nominations'
import { api } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { DataTable, FilterSelect, Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { RowActions } from '#/components/admin/row-actions'
import { useCan } from '#/components/admin/session'
import { StatusTabs } from '#/components/admin/status-tabs'
import { NominationStatusBadge } from '#/components/nominations/nomination-view'
import type { Nomination } from '#/components/nominations/nomination-view'

export const Route = createFileRoute('/admin/awards/')({
  validateSearch: z.object({ tab: z.enum(['nominations', 'nominees', 'areas']).optional(), status: z.string().optional(), nominee: z.coerce.number().optional() }),
  component: AwardsPage,
})

type R = Record<string, any>

function AwardsPage() {
  const { tab = 'nominations' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  return (
    <>
      <PageHeader eyebrow="Modules" title="Awards" description="Staff Reward and Recognition: nominations from the staff portal, the nominees, and the areas of award with their criteria." />
      <Tabs value={tab} onValueChange={(t) => navigate({ search: { tab: t as 'nominations' } })}>
        <TabsList className="mb-5">
          <TabsTrigger value="nominations">
            <Award /> Nominations
          </TabsTrigger>
          <TabsTrigger value="nominees">
            <Users /> Nominees
          </TabsTrigger>
          <TabsTrigger value="areas">
            <Tags /> Areas of award
          </TabsTrigger>
        </TabsList>
        <TabsContent value="nominations">
          <Nominations />
        </TabsContent>
        <TabsContent value="nominees">
          <Nominees />
        </TabsContent>
        <TabsContent value="areas">
          <Areas />
        </TabsContent>
      </Tabs>
    </>
  )
}

const useYears = () => useQuery({ queryKey: ['nomination-years'], queryFn: () => api.get<Array<number>>('/nominations/years'), staleTime: 300_000 })
const useAreas = () => useQuery({ queryKey: ['award-areas'], queryFn: () => api.get<Array<R>>('/nominations/areas') })

function Nominations() {
  const { status = '', nominee } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [q, setQ] = useState('')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [area, setArea] = useState('')
  const [page, setPage] = useState(1)
  const years = useYears()
  const areas = useAreas()
  const { data, isLoading } = useQuery({
    queryKey: ['nominations', { q, year, area, page, status, nominee }],
    queryFn: () => api.get<Page<Nomination> & { counts: Array<{ status: string; count: number }> }>('/nominations', { q, year, area, page, status, nominee: nominee ?? '' }),
    placeholderData: keepPreviousData,
  })
  const yearOptions = [...new Set([new Date().getFullYear(), ...(years.data ?? [])])].map((y) => ({ value: String(y), label: String(y) }))
  return (
    <>
      <StatusTabs
        value={status}
        onChange={(s) => (navigate({ search: (p) => ({ ...p, status: s || undefined }) }), setPage(1))}
        options={NOMINATION_STATUSES.map((s) => ({ value: s, label: NOMINATION_LABELS[s] }))}
        counts={data?.counts}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Nominee, nominator, unit or area…" />
        <FilterSelect label="Year" value={year} onChange={(v) => (setYear(v), setPage(1))} options={yearOptions} />
        <FilterSelect label="Area of award" value={area} onChange={(v) => (setArea(v), setPage(1))} options={(areas.data ?? []).map((a) => ({ value: String(a.id), label: a.title }))} />
        {nominee && (
          <Button variant="outline" size="sm" onClick={() => navigate({ search: (p) => ({ ...p, nominee: undefined }) })}>
            Showing one nominee · show all
          </Button>
        )}
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        rowLink={(n) => ({ to: '/admin/awards/$id', params: { id: String(n.id) } })}
        empty={<EmptyState icon={Award} title="No nominations found" description="Nominations made in the staff portal (Forms → Award nomination) appear here." />}
        columns={[
          { header: 'Nominee', cell: (n) => <StaffCell staffNo={n.nomineeStaffNo} name={n.nomineeName} sub={[n.nomineeRank, n.nomineeUnit].filter(Boolean).join(' · ')} /> },
          { header: 'Area of award', cell: (n) => <span className="block max-w-56 text-xs">{n.areaTitle}</span> },
          { header: 'Nominated by', cell: (n) => <span className="text-xs">{n.nominatorName}</span> },
          { header: 'Date', cell: (n) => <span className="text-xs whitespace-nowrap">{date(n.createdAt)}</span> },
          { header: 'Status', cell: (n) => <NominationStatusBadge status={n.status} /> },
          {
            header: '',
            align: 'right',
            cell: (n) => <RowActions actions={[{ label: 'Print nomination form', icon: Printer, onSelect: () => window.open(`/print/nomination/${n.id}`, '_blank') }]} />,
          },
        ]}
      />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

function Nominees() {
  const navigate = useNavigate({ from: Route.fullPath })
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const years = useYears()
  const { data, isLoading } = useQuery({ queryKey: ['nominations', 'nominees', year], queryFn: () => api.get<{ data: Array<R> }>('/nominations/nominees', { year }) })
  const yearOptions = [...new Set([new Date().getFullYear(), ...(years.data ?? [])])].map((y) => ({ value: String(y), label: String(y) }))
  return (
    <>
      <Toolbar>
        <FilterSelect label="Year" value={year} onChange={setYear} options={yearOptions} />
        <p className="ml-auto text-xs text-muted-foreground">Each nominee once, with how many colleagues nominated them. Open one to read their nominations.</p>
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        empty={<EmptyState icon={Users} title="No nominees for this year" />}
        columns={[
          { header: 'Nominee', cell: (r) => <StaffCell staffNo={r.nomineeStaffNo} name={r.nomineeName} sub={[r.nomineeRank, r.nomineeUnit].filter(Boolean).join(' · ')} /> },
          { header: 'Areas', cell: (r) => <span className="block max-w-72 text-xs">{r.areas}</span> },
          { header: 'Nominations', align: 'right', cell: (r) => <span className="font-mono text-sm font-bold">{r.nominations}</span> },
          { header: 'Nominators', align: 'right', cell: (r) => <span className="font-mono text-xs">{r.nominators}</span> },
          {
            header: '',
            cell: (r) =>
              Number(r.awarded) > 0 ? (
                <Badge tone="success">
                  <Trophy className="size-3" /> Awarded
                </Badge>
              ) : Number(r.shortlisted) > 0 ? (
                <Badge tone="warning">Shortlisted</Badge>
              ) : null,
          },
          {
            header: '',
            align: 'right',
            cell: (r) => (
              <Button size="sm" variant="outline" onClick={() => navigate({ search: { tab: 'nominations', nominee: Number(r.nomineeStaffNo) } })}>
                Read nominations
              </Button>
            ),
          },
        ]}
      />
    </>
  )
}

function Areas() {
  const canEdit = useCan('awards', 'edit')
  const areas = useAreas()
  const [editing, setEditing] = useState<R | null>(null)
  return (
    <>
      <AreaDialog value={editing} onClose={() => setEditing(null)} />
      <Toolbar>
        <p className="text-sm text-muted-foreground">Staff choose one of these when they nominate, and are asked to follow its criteria.</p>
        {canEdit && (
          <Button className="ml-auto" onClick={() => setEditing({})}>
            <Plus /> New area of award
          </Button>
        )}
      </Toolbar>
      <DataTable
        loading={areas.isLoading}
        rows={areas.data}
        empty={<EmptyState icon={Tags} title="No areas of award yet" description="Add the areas staff can be nominated in, with their criteria." />}
        columns={[
          {
            header: 'Area of award',
            cell: (a) => (
              <span className="block max-w-xl">
                <span className="block text-sm font-semibold text-slate-800">{a.title}</span>
                {a.criteria && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{a.criteria}</span>}
              </span>
            ),
          },
          { header: 'For', cell: (a) => <span className="text-xs whitespace-nowrap">{ELIGIBLE_LABELS[a.eligible as keyof typeof ELIGIBLE_LABELS]}</span> },
          { header: 'Nominations', align: 'right', cell: (a) => <span className="font-mono text-xs">{a.nominations}</span> },
          { header: 'Status', cell: (a) => (Number(a.active) ? <Badge tone="success">Open</Badge> : <Badge>Closed</Badge>) },
          {
            header: '',
            align: 'right',
            cell: (a) => (canEdit ? <RowActions actions={[{ label: 'Edit', icon: Pencil, onSelect: () => setEditing(a) }]} /> : null),
          },
        ]}
      />
    </>
  )
}

function AreaDialog({ value, onClose }: { value: R | null; onClose: () => void }) {
  const [form, setForm] = useState<R>({})
  const [error, setError] = useState<string | null>(null)
  const [seen, setSeen] = useState<R | null>(null)
  if (value !== seen) {
    setSeen(value)
    setForm(value ? { title: value.title ?? '', criteria: value.criteria ?? '', eligible: value.eligible ?? 'ALL', active: value.id ? Boolean(Number(value.active)) : true, sort: value.sort ?? 0 } : {})
    setError(null)
  }
  const save = useSave((body: R) => (value?.id ? api.put(`/nominations/areas/${value.id}`, body) : api.post('/nominations/areas', body)), {
    invalidate: ['award-areas'],
    success: value?.id ? 'Area of award updated' : 'Area of award added',
    onDone: onClose,
    onError: setError,
  })
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }))
  return (
    <FormDialog
      open={Boolean(value)}
      onOpenChange={(o) => !o && onClose()}
      title={value?.id ? 'Edit area of award' : 'New area of award'}
      submitLabel="Save"
      busy={save.isPending}
      error={error}
      onSubmit={(e) => (e.preventDefault(), save.mutate(form))}
    >
      <Field label="Title" required className="sm:col-span-2">
        <Input value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Best Junior Staff" />
      </Field>
      <Field label="Criteria" className="sm:col-span-2" hint="What nominators should show. Staff see this when they nominate.">
        <Textarea rows={6} value={form.criteria ?? ''} onChange={(e) => set('criteria', e.target.value)} />
      </Field>
      <Field label="Who may be nominated">
        <NativeSelect value={form.eligible ?? 'ALL'} onChange={(e) => set('eligible', e.target.value)}>
          {ELIGIBLE.map((g) => (
            <option key={g} value={g}>
              {ELIGIBLE_LABELS[g]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Order in the list">
        <Input type="number" min={0} value={form.sort ?? 0} onChange={(e) => set('sort', e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="size-4 accent-primary" checked={Boolean(form.active)} onChange={(e) => set('active', e.target.checked)} />
        Open for nominations
      </label>
    </FormDialog>
  )
}

import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Activity, Eye, RefreshCw, X } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { dateTime } from '#/lib/format'
import { ROLE_LABELS } from '#/lib/labels'
import { AUDIT_ALL_ROLES } from '#/lib/permissions'
import { AUDIT_ACTIONS, LOGIN_METHODS } from '#/lib/audit'
import type { AuditAnalytics } from '#/lib/audit'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect } from '#/components/ui/input'
import { Dialog, DialogContent } from '#/components/ui/dialog'
import { DataTable, FilterSelect, Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { AuditCharts } from '#/components/admin/audit-analytics'
import { useUser } from '#/components/admin/session'

export const Route = createFileRoute('/admin/activity')({ component: ActivityPage })
type Row = Record<string, any> & { id: number }
const ENTITIES: Record<string, string> = {
  staff: 'Staff',
  staff_login: 'Staff login',
  admin_login: 'Admin login',
  dob: 'Date of birth',
  scale: 'Grade',
  unit: 'Unit',
  job: 'Designation',
  position: 'Position',
  leave: 'Leave',
  leave_type: 'Leave type',
  holiday: 'Holiday',
  leave_constant: 'Leave constant',
  leave_weight: 'Entitlement',
  leave_balance: 'Leave balance',
  leave_defer: 'Deferment',
  elevation: 'Elevation',
  renewal: 'Renewal',
  postretire: 'Post-retirement',
  transfer: 'Transfer',
  transfer_request: 'Transfer request',
  nss: 'NSS',
  disciplinary: 'Disciplinary',
  study: 'Study leave',
  promotion: 'Promotion application',
  assessor: 'Assessor',
  notification: 'Notifications',
  email_recovery: 'Password recovery alerts',
  institutional_email_password: 'Institutional email password',
  user: 'Account',
}

const TONES: Record<string, 'success' | 'info' | 'danger' | 'warning'> = {
  create: 'success',
  update: 'info',
  delete: 'danger',
  merge: 'warning',
  warning: 'warning',
  login: 'success',
  login_failed: 'danger',
  logout: 'info',
  switch: 'warning',
  end_service: 'warning',
}
const isoDay = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)

function ActivityPage() {
  const seesAll = AUDIT_ALL_ROLES.includes(useUser().role)
  const [view, setView] = useState<'all' | 'logins' | 'exits'>('logins')
  const [q, setQ] = useState('')
  const [entity, setEntity] = useState('')
  const [audience, setAudience] = useState('')
  const [method, setMethod] = useState('')
  const [outcome, setOutcome] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState(() => isoDay(29))
  const [to, setTo] = useState(() => isoDay())
  const [range, setRange] = useState('30')
  const [staffNo, setStaffNo] = useState<number | undefined>()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Row | null>(null)
  const filters = { view, q, entity, audience, method, outcome, action, from, to, staffNo }
  const validDates = Boolean(from && to && from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86_400_000)
  const logs = useQuery({
    queryKey: ['audit', 'rows', { ...filters, page }],
    queryFn: () => api.get<Page<Row>>('/audit', { ...filters, page }),
    placeholderData: keepPreviousData,
    enabled: validDates,
  })
  const analytics = useQuery({
    queryKey: ['audit', 'analytics', filters],
    queryFn: () => api.get<AuditAnalytics>('/audit/analytics', filters),
    enabled: validDates,
  })
  const selectStaff = (value: number) => {
    setStaffNo(value)
    setQ('')
    setPage(1)
  }
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title={seesAll ? 'Activity & login insights' : 'My activity & login insights'}
        description={
          seesAll
            ? 'Explore staff and admin access, review end-of-service changes, and trace activity across the platform.'
            : 'Review your own admin activity and access history.'
        }
        actions={
          <Button
            variant="outline"
            disabled={!validDates || logs.isFetching || analytics.isFetching}
            onClick={() => {
              void logs.refetch()
              void analytics.refetch()
            }}
          >
            <RefreshCw className={logs.isFetching ? 'animate-spin' : ''} /> Refresh
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 rounded-xl bg-primary-soft p-1" role="group" aria-label="Log category">
          {(
            [
              ['logins', 'Login logs'],
              ['all', 'All activity'],
              ['exits', 'End of service'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={view === value}
              onClick={() => {
                setView(value)
                setEntity('')
                setAction('')
                setAudience('')
                setMethod('')
                setOutcome('')
                setPage(1)
              }}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${view === value ? 'bg-primary text-white shadow-sm' : 'text-primary hover:bg-white/70'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>Period</span>
            <NativeSelect
              aria-label="Period"
              value={range}
              onChange={(e) => {
                setRange(e.target.value)
                if (e.target.value !== 'custom') {
                  setFrom(isoDay(Number(e.target.value) - 1))
                  setTo(isoDay())
                }
                setPage(1)
              }}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="custom">Custom dates</option>
            </NativeSelect>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>From</span>
            <Input
              aria-label="From date"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value)
                setRange('custom')
                setPage(1)
              }}
              className="w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>To</span>
            <Input
              aria-label="To date"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                setRange('custom')
                setPage(1)
              }}
              className="w-40"
            />
          </label>
        </div>
      </div>
      <Toolbar>
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v)
            setStaffNo(undefined)
            setPage(1)
          }}
          placeholder="Search staff number, name, email or activity…"
        />
        {view !== 'exits' && (
          <>
            <FilterSelect
              label="Portal"
              value={audience}
              onChange={(v) => {
                setAudience(v)
                setPage(1)
              }}
              options={[
                { value: 'staff', label: 'Staff portal' },
                { value: 'admin', label: 'Admin' },
              ]}
            />
            <FilterSelect
              label="Method"
              value={method}
              onChange={(v) => {
                setMethod(v)
                setPage(1)
              }}
              options={Object.entries(LOGIN_METHODS).map(([value, label]) => ({ value, label }))}
            />
            <FilterSelect
              label="Result"
              value={outcome}
              onChange={(v) => {
                setOutcome(v)
                setPage(1)
              }}
              options={[
                { value: 'success', label: 'Successful' },
                { value: 'failure', label: 'Failed' },
              ]}
            />
            <FilterSelect
              label="Action"
              value={action}
              onChange={(v) => {
                setAction(v)
                setPage(1)
              }}
              options={Object.entries(AUDIT_ACTIONS)
                .filter(([value]) => view === 'all' || ['login', 'login_failed', 'logout', 'switch'].includes(value))
                .map(([value, label]) => ({ value, label }))}
            />
          </>
        )}
        {view === 'all' && (
          <FilterSelect
            label="Record"
            value={entity}
            onChange={(v) => {
              setEntity(v)
              setPage(1)
            }}
            options={Object.entries(ENTITIES).map(([value, label]) => ({ value, label }))}
          />
        )}
      </Toolbar>
      {staffNo && (
        <button
          className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary"
          onClick={() => {
            setStaffNo(undefined)
            setPage(1)
          }}
        >
          Staff {staffNo}
          <X className="size-3" />
          <span className="sr-only">Clear staff filter</span>
        </button>
      )}
      {!validDates ? (
        <p role="alert" className="mb-5 rounded-xl bg-secondary-soft p-4 text-sm">
          Choose valid dates spanning up to 366 days, with the start before the end.
        </p>
      ) : (
        <>
          {analytics.isError ? (
            <p role="alert" className="mb-5 rounded-xl bg-secondary-soft p-4 text-sm">
              {errorMessage(analytics.error)}
            </p>
          ) : analytics.data ? (
            <AuditCharts data={analytics.data} onStaff={selectStaff} activityOnly={view !== 'logins'} />
          ) : (
            <div className="mb-5 h-52 animate-pulse rounded-2xl bg-primary-soft" aria-label="Loading analytics" />
          )}
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-base font-bold text-primary">
              {view === 'exits' ? 'End-of-service history' : 'Event history'}
            </h2>
            <p className="text-xs text-muted-foreground">{logs.data?.total ?? 0} matching events</p>
          </div>
          {logs.isError ? (
            <p role="alert" className="rounded-xl bg-secondary-soft p-4 text-sm">
              {errorMessage(logs.error)}
            </p>
          ) : (
            <DataTable
              loading={logs.isLoading}
              rows={logs.data?.data}
              empty={
                <EmptyState
                  icon={Activity}
                  title="No matching activity"
                  description="Try another date range or adjust your filters."
                />
              }
              columns={[
                {
                  header: 'When',
                  cell: (r) => (
                    <span className="text-xs whitespace-nowrap text-muted-foreground">{dateTime(r.createdAt)}</span>
                  ),
                },
                {
                  header: 'Action',
                  cell: (r) => <Badge tone={TONES[r.action] ?? 'neutral'}>{AUDIT_ACTIONS[r.action] ?? r.action}</Badge>,
                },
                {
                  header: 'Staff',
                  cell: (r) =>
                    r.subjectStaffNo ? (
                      <button className="text-left hover:underline" onClick={() => selectStaff(r.subjectStaffNo)}>
                        <span className="block text-xs font-semibold">{r.fullName || 'Staff member'}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">{r.subjectStaffNo}</span>
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    ),
                },
                {
                  header: 'Summary',
                  cell: (r) => <span className="block max-w-md text-xs leading-relaxed">{r.summary}</span>,
                },
                {
                  header: 'Account / method',
                  cell: (r) => (
                    <span className="text-xs">
                      <span className="block font-medium">
                        {r.userName ||
                          (r.audience === 'staff' && r.subjectStaffNo
                            ? r.fullName || `Staff ${r.subjectStaffNo}`
                            : r.audience
                              ? 'Unidentified'
                              : 'System')}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {r.method
                          ? LOGIN_METHODS[r.method]
                          : (ROLE_LABELS[r.userRole as keyof typeof ROLE_LABELS] ?? '')}
                        {r.audience ? ` · ${r.audience === 'staff' ? 'Staff portal' : 'Admin'}` : ''}
                      </span>
                    </span>
                  ),
                },
                {
                  header: 'IP',
                  cell: (r) => <span className="font-mono text-[10px] text-muted-foreground">{r.ip || '—'}</span>,
                },
                {
                  header: '',
                  cell: (r) => (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`View event ${r.id}`}
                      onClick={() => setSelected(r)}
                    >
                      <Eye className="size-4" />
                    </Button>
                  ),
                },
              ]}
            />
          )}
          {logs.data && !logs.isError && (
            <Pagination page={page} pageSize={logs.data.pageSize} total={logs.data.total} onChange={setPage} />
          )}
        </>
      )}
      {selected && <EventDetails row={selected} onClose={() => setSelected(null)} />}
    </>
  )
}

function EventDetails({ row, onClose }: { row: Row; onClose: () => void }) {
  const details = row.details as {
    before?: Record<string, string | null>
    after?: Record<string, string | null>
  } | null
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={AUDIT_ACTIONS[row.action] ?? row.action}
        description={`Event #${row.id} · ${dateTime(row.createdAt)}`}
        className="max-w-2xl"
      >
        <p className="text-sm leading-relaxed">{row.summary}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-xs">
          {Object.entries({
            Staff: row.subjectStaffNo,
            'Account / actor': row.userName || (row.audience ? row.fullName || 'Unidentified' : 'System'),
            Record: ENTITIES[row.entity] ?? row.entity,
            Method: LOGIN_METHODS[row.method],
            Result: row.outcome,
            'Reported IP': row.ip,
          }).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-semibold">{value || '—'}</dd>
            </div>
          ))}
        </dl>
        {details?.before && details.after && (
          <div className="mt-6 space-y-4">
            <h3 className="text-sm font-bold text-primary">Recorded changes</h3>
            {(
              [
                ['staffStatus', 'Status'],
                ['exitDate', 'Exit date'],
                ['exitRemark', 'Exit reason'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <p className="mb-2 text-xs font-semibold">{label}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-accent p-3">
                    <p className="mb-1 text-[10px] font-bold uppercase text-muted-foreground">Before</p>
                    <p className="whitespace-pre-wrap break-words text-xs">{details.before?.[key] || 'Not set'}</p>
                  </div>
                  <div className="rounded-xl bg-primary-soft p-3">
                    <p className="mb-1 text-[10px] font-bold uppercase text-primary/60">After</p>
                    <p className="whitespace-pre-wrap break-words text-xs text-primary">
                      {details.after?.[key] || 'Not set'}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

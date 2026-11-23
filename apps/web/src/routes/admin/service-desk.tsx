import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { FileText, LifeBuoy, Mail, MessageSquareReply, Trash2, UserPlus, Users } from 'lucide-react'
import { cn } from '@hrms/ui'
import { api } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { dateTime } from '#/lib/format'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { NativeSelect, Textarea } from '#/components/ui/input'
import { DataTable, FilterSelect, Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { useCan } from '#/components/admin/session'
import { StatusTabs } from '#/components/admin/status-tabs'
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES } from '#/components/portal/labels'
import { SUPPORT_LABELS } from '#/lib/support'
import { Switch } from '#/components/ui/switch'
import { useConfirm } from '#/components/admin/confirm'
import { StaffField } from '#/components/admin/staff-field'
import { contactCorrectionColumn } from '#/lib/contact-correction'

export const Route = createFileRoute('/admin/service-desk')({ component: ServiceDesk })

type R = Record<string, any>
const CATEGORIES: Record<string, string> = { HELPDESK: 'Helpdesk & Support (all)', ...SUPPORT_LABELS }

function ServiceDesk() {
  const [tab, setTab] = useState<'requests' | 'assignees'>('requests')
  return (
    <>
      <PageHeader
        eyebrow="System"
        title="Service desk"
        description="Requests staff raise from the staff portal: Helpdesk & Support (data corrections, finance & XPay, Zoom, Google, internet, hardware, software, HR, estate, audit), Eduroam & Wi-Fi and counselling. Replies go to the staff member’s portal inbox."
      />
      <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto">
        {(
          [
            ['requests', 'Requests', LifeBuoy],
            ['assignees', 'Category assignees', Users],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn('flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold', tab === value ? 'border-primary bg-primary text-white' : 'bg-white text-slate-600 hover:border-border-strong')}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>
      {tab === 'requests' ? <Requests /> : <Assignees />}
    </>
  )
}

function Requests() {
  const canEdit = useCan('servicedesk', 'edit')
  const [status, setStatus] = useState('OPEN')
  const [category, setCategory] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [replying, setReplying] = useState<R | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['service-desk', { status, category, q, page }],
    queryFn: () => api.get<Page<R> & { counts: Array<{ status: string; count: number }> }>('/service-desk', { status, category, q, page }),
    placeholderData: keepPreviousData,
  })
  const reset = () => setPage(1)
  return (
    <>
      <ReplyDialog key={replying?.id ?? 'closed'} request={replying} onClose={() => setReplying(null)} />
      <StatusTabs
        value={status}
        onChange={(s) => (setStatus(s), reset())}
        options={Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
        counts={data?.counts}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), reset())} placeholder="Subject, details, name or staff number…" />
        <FilterSelect label="Service" value={category} onChange={(v) => (setCategory(v), reset())} options={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label }))} />
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        empty={<EmptyState icon={LifeBuoy} title="No requests" />}
        columns={[
          { header: 'Staff', cell: (r: R) => <StaffCell staffNo={r.staffNo} name={r.fullName} sub={r.unitName} /> },
          {
            header: 'Request',
            cell: (r: R) => (
              <span className="block max-w-[26rem] min-w-56">
                <span className="flex items-center gap-1.5">
                  <Badge dot={false}>{CATEGORIES[r.category] ?? r.category}</Badge>
                  <span className="truncate font-semibold text-slate-800">{r.title}</span>
                </span>
                {r.dataField && (
                  <span className="mt-1 block rounded-lg bg-warning-light/50 px-2.5 py-1.5 text-xs text-slate-700">
                    <b>{r.dataField}:</b> {r.currentValue || '—'} → <b className="text-success">{r.correctValue || '—'}</b>
                  </span>
                )}
                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{r.description}</span>
                {r.attachment && (
                  <a href={r.attachment} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                    <FileText className="size-3.5" /> {r.attachmentName ?? 'Attachment'}
                  </a>
                )}
              </span>
            ),
          },
          { header: 'Raised', cell: (r: R) => <span className="text-xs whitespace-nowrap">{dateTime(r.createdAt)}</span> },
          {
            header: 'Status',
            cell: (r: R) => (
              <span className="block max-w-48">
                <Badge tone={REQUEST_STATUS_TONES[r.status] ?? 'neutral'}>{REQUEST_STATUS_LABELS[r.status] ?? r.status}</Badge>
                {r.respondedByName && <span className="mt-1 block truncate text-xs text-muted-foreground">by {r.respondedByName}</span>}
              </span>
            ),
          },
          {
            header: '',
            align: 'right',
            cell: (r: R) =>
              canEdit && r.status !== 'CLOSED' ? (
                <Button size="sm" variant="outline" onClick={() => setReplying(r)}>
                  <MessageSquareReply /> Reply
                </Button>
              ) : null,
          },
        ]}
      />
      {data && data.total > data.pageSize && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

function ReplyDialog({ request, onClose }: { request: R | null; onClose: () => void }) {
  const contact = request?.category === 'DATA_CORRECTION' && Boolean(contactCorrectionColumn(request.dataField))
  const canApply = useCan('staff', 'edit') && contact && ['OPEN', 'IN_PROGRESS'].includes(request?.status)
  const [status, setStatus] = useState(contact ? 'IN_PROGRESS' : 'RESOLVED')
  const [verified, setVerified] = useState(false)
  const [response, setResponse] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useSave((v: { id: number; status: string; response: string }) => verified && canApply
    ? api.post(`/service-desk/${v.id}/apply-correction`, { verified: true, response: v.response })
    : api.post(`/service-desk/${v.id}/respond`, { status: v.status, response: v.response }), {
    invalidate: ['service-desk', 'staff', 'portal', 'audit'],
    success: 'Reply sent to the staff member',
    onDone: () => (setResponse(''), onClose()),
    onError: setError,
  })
  return (
    <FormDialog
      open={Boolean(request)}
      onOpenChange={(o) => !o && (onClose(), setError(null))}
      title={request ? `Reply: ${request.title}` : 'Reply'}
      description={request ? `${request.fullName} (${request.staffNo}) · ${request.phone ?? ''} ${request.uccMail ?? ''}` : undefined}
      submitLabel={verified && canApply ? 'Verify and apply correction' : 'Send reply'}
      busy={save.isPending}
      error={error}
      onSubmit={(e) => (e.preventDefault(), request && save.mutate({ id: request.id, status, response }))}
    >
      {request?.dataField && (
        <p className="rounded-xl bg-warning-light/50 px-4 py-3 text-sm text-slate-700 sm:col-span-2">
          <b>Correct {request.dataField}:</b> {request.currentValue || '—'} → <b>{request.correctValue || '—'}</b>
          {request.attachment && (
            <a href={request.attachment} target="_blank" rel="noreferrer" className="ml-2 font-semibold text-primary hover:underline">
              View proof
            </a>
          )}
        </p>
      )}
      {request && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm break-words whitespace-pre-line text-slate-700 sm:col-span-2">{request.description}</p>}
      {request?.response && <p className="text-xs text-muted-foreground sm:col-span-2">Previous reply: {request.response}</p>}
      {canApply && (
        <label className="flex items-start gap-3 rounded-xl border border-pink-200 bg-pink-50 p-3 text-sm sm:col-span-2">
          <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="mt-1" />
          <span>I have verified the staff member’s identity and supporting evidence. Apply this correction to the HR record.</span>
        </label>
      )}
      <Field label={verified && canApply ? 'Verification notes and reply' : 'Reply'} required className="sm:col-span-2">
        <Textarea rows={4} value={response} onChange={(e) => setResponse(e.target.value)} />
      </Field>
      {!(verified && canApply) && <Field label="Status">
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="IN_PROGRESS">In progress (still working on it)</option>
          {!contact && <option value="RESOLVED">Resolved</option>}
          <option value="CLOSED">Close without applying changes</option>
        </NativeSelect>
      </Field>}
    </FormDialog>
  )
}

type Category = { code: string; label: string; open: number; assignees: Array<R> }

/** Who each category goes to: they get a portal inbox message and (optionally) an email for every new request. */
function Assignees() {
  const canManage = useCan('servicedesk', 'manage')
  const { confirm, dialog } = useConfirm()
  const [adding, setAdding] = useState<Category | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['service-desk', 'assignees'], queryFn: () => api.get<{ categories: Array<Category> }>('/service-desk/assignees') })
  const remove = useSave((id: number) => api.delete(`/service-desk/assignees/${id}`), { invalidate: ['service-desk'], success: 'Removed' })
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>
  return (
    <>
      {dialog}
      <AssignDialog category={adding} onClose={() => setAdding(null)} />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Assign the people who handle each kind of request. They get a message in their staff-portal inbox and an email whenever a staff member raises one. Counselling requests are confidential and go to no one but HR.
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(data?.categories ?? []).map((cat) => (
          <div key={cat.code} className="flex flex-col rounded-2xl border bg-white p-4">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{cat.label}</p>
                <p className="text-xs text-muted-foreground">{cat.open ? `${cat.open} open request${cat.open === 1 ? '' : 's'}` : 'No open requests'}</p>
              </div>
              {canManage && (
                <Button size="sm" variant="outline" onClick={() => setAdding(cat)}>
                  <UserPlus /> Assign
                </Button>
              )}
            </div>
            {cat.assignees.length === 0 ? (
              <p className="rounded-xl border border-dashed px-3 py-2.5 text-xs text-muted-foreground">No one assigned: requests wait in this service desk.</p>
            ) : (
              <ul className="space-y-2">
                {cat.assignees.map((a) => (
                  <li key={a.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <StaffCell staffNo={a.staffNo} name={a.fullName} sub={[a.jobTitle, a.uccMail].filter(Boolean).join(' · ')} />
                    </span>
                    {Number(a.notifyEmail) ? <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-label="Gets emails" /> : null}
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Remove"
                        onClick={() => confirm({ title: `Remove ${a.fullName}?`, description: `They will no longer be told about new ${cat.label.toLowerCase()} requests.`, confirmLabel: 'Remove', danger: true, onConfirm: () => remove.mutateAsync(a.id) })}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function AssignDialog({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const [staffNo, setStaffNo] = useState<number | null>(null)
  const [email, setEmail] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const save = useSave((v: { category: string; staffNo: number; notifyEmail: boolean }) => api.post('/service-desk/assignees', v), {
    invalidate: ['service-desk'],
    success: 'Assigned',
    onDone: () => (setStaffNo(null), setEmail(true), onClose()),
    onError: setError,
  })
  return (
    <FormDialog
      open={Boolean(category)}
      onOpenChange={(o) => !o && (onClose(), setError(null))}
      title={`Assign to ${category?.label ?? ''}`}
      description="They are told about every new request in this category."
      submitLabel="Assign"
      busy={save.isPending}
      error={error}
      onSubmit={(e) => (e.preventDefault(), staffNo ? save.mutate({ category: category!.code, staffNo, notifyEmail: email }) : setError('Enter the staff number.'))}
    >
      <Field label="Staff member" required className="sm:col-span-2">
        <StaffField value={staffNo} onChange={(v) => setStaffNo((v as number) || null)} />
      </Field>
      <label className="flex items-center gap-3 sm:col-span-2">
        <Switch checked={email} onCheckedChange={setEmail} />
        <span className="text-sm font-medium">Also email them (UCC email) for each new request</span>
      </label>
    </FormDialog>
  )
}

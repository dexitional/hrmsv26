// Staff vehicles & maintenance: registered vehicles (from staff in the portal
// or entered by HR), inspections (one at a time or a mass exercise), the
// inspector's record, and campus vehicle passes (personal and commercial).
import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Ban, Bike, Car, CalendarPlus, ClipboardCheck, FileText, IdCard, Layers, Pencil, Plus, ShieldCheck, Trash2, XCircle } from 'lucide-react'
import { api } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { date, dateTime, num } from '#/lib/format'
import { properName } from '#/lib/text-case'
import { inspectionExerciseSchema, inspectionResultSchema, vehiclePassSchema, vehicleSchema } from '#/lib/schemas'
import {
  DOCS_STATUS_LABELS,
  INSPECTION_STATUS_LABELS,
  PASS_CATEGORY_LABELS,
  VEHICLE_TYPES,
  VEHICLE_TYPE_LABELS,
  VERDICT_LABELS,
} from '#/lib/vehicles'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { StatCard } from '#/components/admin/charts'
import { Combobox } from '#/components/admin/combobox'
import { useConfirm } from '#/components/admin/confirm'
import { DataTable, FilterSelect, Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { RowActions } from '#/components/admin/row-actions'
import { VehicleFields } from '#/components/vehicles/vehicle-fields'
import { useCan, useUser } from '#/components/admin/session'
import { StaffField } from '#/components/admin/staff-field'
import { StatusTabs } from '#/components/admin/status-tabs'

const TABS = ['vehicles', 'inspections', 'exercises', 'passes'] as const

export const Route = createFileRoute('/admin/vehicles')({
  validateSearch: z.object({ tab: z.enum(TABS).optional(), exercise: z.coerce.number().optional() }),
  component: VehiclesPage,
})

type R = Record<string, any>

const VEHICLE_TONE = (s: string) => (s === 'ACTIVE' ? 'success' : 'warning')
const INSPECTION_TONE: Record<string, 'warning' | 'info' | 'success' | 'danger' | 'neutral'> = { STAGED: 'warning', DOCS_SUBMITTED: 'info', PASSED: 'success', FAILED: 'danger', CANCELLED: 'neutral' }
const TypeIcon = ({ type }: { type: string }) => (type === 'MOTOR' || type === 'BICYCLE' ? <Bike className="size-4" /> : <Car className="size-4" />)

function InspectionBadge({ r }: { r: R }) {
  const key = r.status === 'INSPECTED' ? r.verdict : r.status
  const label = r.status === 'INSPECTED' ? VERDICT_LABELS[r.verdict] : INSPECTION_STATUS_LABELS[r.status]
  return <Badge tone={INSPECTION_TONE[key] ?? 'neutral'}>{label ?? key}</Badge>
}

function VehiclesPage() {
  const { tab = 'vehicles', exercise } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const summary = useQuery({ queryKey: ['vehicles', 'summary'], queryFn: () => api.get<Record<string, number>>('/vehicles/summary') })
  const s = summary.data
  return (
    <>
      <PageHeader
        eyebrow="Modules"
        title="Vehicles"
        description="Staff vehicle registrations, inspections (single or a mass exercise) and the campus vehicle passes sold to staff and commercial buyers."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Registered vehicles" value={num(s?.vehicles ?? 0)} icon={Car} accent />
        <StatCard label="Active" value={num(s?.active ?? 0)} icon={ShieldCheck} />
        <StatCard label="Awaiting approval" value={num(s?.pending ?? 0)} icon={Car} />
        <StatCard label="Awaiting documents" value={num(s?.awaitingDocs ?? 0)} icon={FileText} />
        <StatCard label="Ready to inspect" value={num(s?.toInspect ?? 0)} icon={ClipboardCheck} />
        <StatCard label="Valid passes" value={num(s?.passes ?? 0)} icon={IdCard} />
      </div>
      <Tabs value={tab} onValueChange={(t) => navigate({ search: { tab: t as (typeof TABS)[number] } })}>
        <TabsList className="mb-5">
          <TabsTrigger value="vehicles"><Car /> Vehicles</TabsTrigger>
          <TabsTrigger value="inspections"><ClipboardCheck /> Inspections</TabsTrigger>
          <TabsTrigger value="exercises"><Layers /> Mass inspections</TabsTrigger>
          <TabsTrigger value="passes"><IdCard /> Vehicle passes</TabsTrigger>
        </TabsList>
        <TabsContent value="vehicles"><VehiclesTab /></TabsContent>
        <TabsContent value="inspections"><InspectionsTab exercise={exercise} onClearExercise={() => navigate({ search: { tab: 'inspections' } })} /></TabsContent>
        <TabsContent value="exercises"><ExercisesTab onOpen={(id) => navigate({ search: { tab: 'inspections', exercise: id } })} /></TabsContent>
        <TabsContent value="passes"><PassesTab /></TabsContent>
      </Tabs>
    </>
  )
}

// ---------------------------------------------------------------- Vehicles

function VehiclesTab() {
  const canEdit = useCan('vehicles', 'edit')
  const canManage = useCan('vehicles', 'manage')
  const { confirm, dialog } = useConfirm()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<R | null | undefined>(undefined)
  const [scheduling, setScheduling] = useState<R | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', 'list', { q, type, status, page }],
    queryFn: () => api.get<Page<R>>('/vehicles', { q, type, status, page }),
    placeholderData: keepPreviousData,
  })
  const remove = useSave((id: number) => api.delete(`/vehicles/${id}`), { invalidate: ['vehicles'], success: 'Vehicle deleted' })
  const reset = () => setPage(1)
  return (
    <>
      {dialog}
      <VehicleDialog row={editing} onClose={() => setEditing(undefined)} />
      <ScheduleDialog vehicle={scheduling} onClose={() => setScheduling(null)} />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), reset())} placeholder="Plate, make, owner or staff number…" />
        <FilterSelect label="Type" value={type} onChange={(v) => (setType(v), reset())} options={VEHICLE_TYPES.map((t) => ({ value: t, label: VEHICLE_TYPE_LABELS[t]! }))} />
        <FilterSelect label="Status" value={status} onChange={(v) => (setStatus(v), reset())} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive / awaiting approval' }]} />
        {canEdit && (
          <Button className="ml-auto" onClick={() => setEditing(null)}>
            <Plus /> Register vehicle
          </Button>
        )}
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        empty={<EmptyState icon={Car} title="No vehicles registered" />}
        columns={[
          {
            header: 'Vehicle',
            cell: (r: R) => (
              <span className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <TypeIcon type={r.vehicleType} />
                </span>
                <span className="min-w-0">
                  <span className="block font-mono text-sm font-bold tracking-wide text-slate-900">{r.plateNo}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[r.make, r.model, r.color].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
            ),
          },
          {
            header: 'Owner',
            cell: (r: R) =>
              r.ownerStaffNo ? <StaffCell staffNo={r.ownerStaffNo} name={properName(r.ownerFullName ?? r.ownerName)} sub={r.ownerName && properName(r.ownerName) !== properName(r.ownerFullName) ? `Documents: ${properName(r.ownerName)}` : undefined} /> : <span className="text-sm">{properName(r.ownerName)}</span>,
          },
          { header: 'Applied', cell: (r: R) => <span className="text-xs whitespace-nowrap">{date(r.applicationDate)}<span className="block text-muted-foreground">{r.source === 'PORTAL' ? 'Staff portal' : 'HR'}</span></span> },
          { header: 'Inspection', cell: (r: R) => (r.inspectionStatus ? <InspectionBadge r={{ status: r.inspectionStatus, verdict: r.inspectionVerdict }} /> : <span className="text-xs text-muted-foreground">Never</span>) },
          { header: 'Pass', cell: (r: R) => (r.passNo ? <span className="font-mono text-xs whitespace-nowrap">{r.passNo}</span> : <span className="text-xs text-muted-foreground">—</span>) },
          { header: 'Status', cell: (r: R) => <Badge tone={VEHICLE_TONE(r.status)}>{r.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge> },
          {
            header: '',
            align: 'right',
            cell: (r: R) => (
              <RowActions
                actions={[
                  { label: 'Edit', icon: Pencil, hidden: !canEdit, onSelect: () => setEditing(r) },
                  { label: 'Schedule inspection', icon: CalendarPlus, hidden: !canEdit || ['STAGED', 'DOCS_SUBMITTED'].includes(r.inspectionStatus), onSelect: () => setScheduling(r) },
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    hidden: !canManage,
                    onSelect: () => confirm({ title: `Delete ${r.plateNo}?`, description: 'The registration and its inspections are removed.', danger: true, confirmLabel: 'Delete', onConfirm: () => remove.mutateAsync(r.id) }),
                  },
                ]}
              />
            ),
          },
        ]}
      />
      {data && data.total > data.pageSize && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

type VIn = z.input<typeof vehicleSchema>

function VehicleDialog({ row, onClose }: { row: R | null | undefined; onClose: () => void }) {
  const open = row !== undefined
  const [error, setError] = useState<string | null>(null)
  const { register, control, handleSubmit, reset, formState: { errors } } = useForm<VIn>({ resolver: zodResolver(vehicleSchema) })
  useEffect(() => {
    if (!open) return
    setError(null)
    reset({
      vehicleType: row?.vehicleType ?? 'CAR',
      make: row?.make ?? '',
      model: row?.model ?? '',
      plateNo: row?.plateNo ?? '',
      engineCapacity: row?.engineCapacity ?? '',
      chassisNo: row?.chassisNo ?? '',
      color: row?.color ?? '',
      registrationDate: row?.registrationDate ?? '',
      description: row?.description ?? '',
      ownerName: properName(row?.ownerName) ?? '',
      applicationDate: row?.applicationDate ?? new Date().toISOString().slice(0, 10),
      status: row?.status ?? 'ACTIVE',
      ownerStaffNo: row?.ownerStaffNo ?? '',
    } as VIn)
  }, [open, row, reset])
  const save = useSave((v: VIn) => (row ? api.put(`/vehicles/${row.id}`, v) : api.post('/vehicles', v)), {
    invalidate: ['vehicles'],
    success: row ? 'Vehicle updated' : 'Vehicle registered',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog wide open={open} onOpenChange={(o) => !o && onClose()} title={row ? `Edit ${row.plateNo}` : 'Register a vehicle'} busy={save.isPending} error={error} onSubmit={handleSubmit((v) => save.mutate(v))}>
      <VehicleFields register={register} errors={errors} />
      <Field label="Owner (staff number)" error={errors.ownerStaffNo?.message} hint="Leave empty for a vehicle not owned by staff">
        <Controller control={control} name="ownerStaffNo" render={({ field }) => <StaffField value={(field.value as number) || null} onChange={(v) => field.onChange(v ?? '')} />} />
      </Field>
      <Field label="Application date">
        <Input type="date" {...register('applicationDate')} />
      </Field>
      <Field label="Status">
        <NativeSelect {...register('status')}>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </NativeSelect>
      </Field>
    </FormDialog>
  )
}

function ScheduleDialog({ vehicle, onClose }: { vehicle: R | null; onClose: () => void }) {
  const [scheduledDate, setScheduledDate] = useState('')
  const [docsDue, setDocsDue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useSave(() => api.post(`/vehicles/${vehicle!.id}/inspection`, { scheduledDate, docsDue }), {
    invalidate: ['vehicles'],
    success: 'Inspection scheduled; the owner has been asked for documents',
    onDone: () => (setScheduledDate(''), setDocsDue(''), onClose()),
    onError: setError,
  })
  return (
    <FormDialog
      open={Boolean(vehicle)}
      onOpenChange={(o) => !o && onClose()}
      title={`Schedule an inspection of ${vehicle?.plateNo ?? ''}`}
      description="The owner is asked in their staff-portal inbox to upload road-worthiness and insurance proof."
      submitLabel="Schedule"
      busy={save.isPending}
      error={error}
      onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}
    >
      <Field label="Documents due by">
        <Input type="date" value={docsDue} onChange={(e) => setDocsDue(e.target.value)} />
      </Field>
      <Field label="Inspection date">
        <Input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
      </Field>
    </FormDialog>
  )
}

// ---------------------------------------------------------------- Inspections

function InspectionsTab({ exercise, onClearExercise }: { exercise?: number; onClearExercise: () => void }) {
  const canEdit = useCan('vehicles', 'edit')
  const { confirm, dialog } = useConfirm()
  const [status, setStatus] = useState('DOCS_SUBMITTED')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [inspecting, setInspecting] = useState<R | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', 'inspections', { status, q, page, exercise }],
    queryFn: () => api.get<Page<R> & { counts: Array<{ status: string; count: number }> }>('/vehicles/inspections', { status, q, page, exercise }),
    placeholderData: keepPreviousData,
  })
  const cancel = useSave((id: number) => api.post(`/vehicles/inspections/${id}/cancel`), { invalidate: ['vehicles'], success: 'Inspection cancelled' })
  return (
    <>
      {dialog}
      <InspectDialog inspection={inspecting} onClose={() => setInspecting(null)} />
      {exercise && (
        <p className="mb-3 text-sm">
          Showing one mass inspection exercise.{' '}
          <button type="button" onClick={onClearExercise} className="font-semibold text-primary hover:underline">
            Show all inspections
          </button>
        </p>
      )}
      <StatusTabs
        value={status}
        onChange={(v) => (setStatus(v), setPage(1))}
        options={[
          { value: 'DOCS_SUBMITTED', label: 'Ready to inspect' },
          { value: 'STAGED', label: 'Awaiting documents' },
          { value: 'PASSED', label: 'Passed' },
          { value: 'FAILED', label: 'Failed' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ]}
        counts={data?.counts}
      />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Plate, owner, staff number or pass…" />
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        empty={<EmptyState icon={ClipboardCheck} title="No inspections here" />}
        columns={[
          {
            header: 'Vehicle',
            cell: (r: R) => (
              <span className="block">
                <span className="block font-mono text-sm font-bold">{r.plateNo}</span>
                <span className="block text-xs text-muted-foreground">{[r.make, r.model].filter(Boolean).join(' ')}</span>
              </span>
            ),
          },
          { header: 'Owner', cell: (r: R) => (r.ownerStaffNo ? <StaffCell staffNo={r.ownerStaffNo} name={properName(r.ownerFullName ?? r.ownerName)} /> : <span className="text-sm">{properName(r.ownerName)}</span>) },
          { header: 'Scheduled', cell: (r: R) => <span className="text-xs whitespace-nowrap">{date(r.scheduledDate) || '—'}{r.exerciseTitle && <span className="block max-w-40 truncate text-muted-foreground">{r.exerciseTitle}</span>}</span> },
          {
            header: 'Documents',
            cell: (r: R) =>
              r.roadworthyDoc ? (
                <span className="flex flex-col gap-0.5 text-xs">
                  <a href={r.roadworthyDoc} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">Road-worthiness</a>
                  <a href={r.insuranceDoc} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">Insurance</a>
                  <span className="text-muted-foreground">{DOCS_STATUS_LABELS[r.docsStatus]}</span>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">{r.docsDue ? `Due ${date(r.docsDue)}` : 'Not uploaded'}</span>
              ),
          },
          { header: 'Status', cell: (r: R) => <span className="block"><InspectionBadge r={r} />{r.inspectedAt && <span className="mt-1 block text-xs text-muted-foreground">{dateTime(r.inspectedAt)} · {r.inspectedBy}</span>}</span> },
          {
            header: '',
            align: 'right',
            cell: (r: R) =>
              canEdit && r.status !== 'CANCELLED' ? (
                <span className="flex justify-end gap-1.5">
                  <Button size="sm" variant={r.status === 'DOCS_SUBMITTED' ? 'default' : 'outline'} onClick={() => setInspecting(r)}>
                    <ClipboardCheck /> {r.status === 'INSPECTED' ? 'Edit record' : 'Inspect'}
                  </Button>
                  {r.status !== 'INSPECTED' && (
                    <Button size="sm" variant="ghost" aria-label="Cancel" onClick={() => confirm({ title: `Cancel the inspection of ${r.plateNo}?`, confirmLabel: 'Cancel inspection', danger: true, onConfirm: () => cancel.mutateAsync(r.id) })}>
                      <XCircle />
                    </Button>
                  )}
                </span>
              ) : null,
          },
        ]}
      />
      {data && data.total > data.pageSize && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

type RIn = z.input<typeof inspectionResultSchema>

function InspectDialog({ inspection, onClose }: { inspection: R | null; onClose: () => void }) {
  const session = useUser()
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<RIn>({ resolver: zodResolver(inspectionResultSchema) })
  useEffect(() => {
    if (!inspection) return
    setError(null)
    reset({
      docsStatus: inspection.docsStatus ?? 'PENDING',
      verdict: inspection.verdict ?? 'PENDING',
      passNo: inspection.passNo ?? '',
      inspectedBy: inspection.inspectedBy ?? session?.fullName ?? '',
      remarks: inspection.remarks ?? '',
    })
  }, [inspection, reset, session?.fullName])
  const save = useSave((v: RIn) => api.post(`/vehicles/inspections/${inspection!.id}/result`, v), {
    invalidate: ['vehicles'],
    success: 'Inspection record saved; the owner has been told',
    onDone: onClose,
    onError: setError,
  })
  const verdict = watch('verdict')
  return (
    <FormDialog
      wide
      open={Boolean(inspection)}
      onOpenChange={(o) => !o && onClose()}
      title={`Inspect ${inspection?.plateNo ?? ''}`}
      description={inspection ? `${[inspection.make, inspection.model, inspection.color].filter(Boolean).join(' ')} · ${properName(inspection.ownerFullName ?? inspection.ownerName) ?? ''}. The date of inspection is recorded when you save a verdict.` : undefined}
      submitLabel="Save record"
      busy={save.isPending}
      error={error}
      onSubmit={handleSubmit((v) => save.mutate(v))}
    >
      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:col-span-2 sm:grid-cols-2">
        {inspection?.roadworthyDoc ? (
          <>
            <a href={inspection.roadworthyDoc} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">
              <FileText className="size-4" /> Road-worthiness certificate
            </a>
            <a href={inspection.insuranceDoc} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">
              <FileText className="size-4" /> Insurance certificate
            </a>
          </>
        ) : (
          <p className="text-muted-foreground sm:col-span-2">The owner has not uploaded documents yet.</p>
        )}
      </div>
      <Field label="Documents verified" required>
        <NativeSelect {...register('docsStatus')}>
          <option value="PENDING">Not verified yet</option>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected (owner uploads again)</option>
        </NativeSelect>
      </Field>
      <Field label="Verdict" required hint={verdict === 'PASSED' ? 'A vehicle that passes becomes active.' : undefined}>
        <NativeSelect {...register('verdict')}>
          <option value="PENDING">Not inspected yet</option>
          <option value="PASSED">Passed</option>
          <option value="FAILED">Failed</option>
        </NativeSelect>
      </Field>
      <Field label="UCC vehicle pass number" error={errors.passNo?.message} hint="The pass on the vehicle, if any">
        <Input {...register('passNo')} className="font-mono uppercase" placeholder="UCC-P-2026-00012" />
      </Field>
      <Field label="Inspected by" required error={errors.inspectedBy?.message}>
        <Input {...register('inspectedBy')} />
      </Field>
      <Field label="Remarks" error={errors.remarks?.message} className="sm:col-span-2">
        <Textarea rows={3} {...register('remarks')} placeholder="Condition of tyres, lights, brakes… or why the documents were rejected" />
      </Field>
    </FormDialog>
  )
}

// ---------------------------------------------------------------- Mass inspections

function ExercisesTab({ onOpen }: { onOpen: (id: number) => void }) {
  const canManage = useCan('vehicles', 'manage')
  const [open, setOpen] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['vehicles', 'exercises'], queryFn: () => api.get<Array<R>>('/vehicles/exercises') })
  return (
    <>
      <ExerciseDialog open={open} onClose={() => setOpen(false)} />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          A mass inspection stages a new inspection for every active registered vehicle. Owners are asked in their staff-portal inbox to upload road-worthiness and insurance proof; the inspector then verifies the documents and
          inspects each vehicle.
        </p>
        {canManage && (
          <Button onClick={() => setOpen(true)}>
            <Layers /> Start a mass inspection
          </Button>
        )}
      </div>
      <DataTable
        loading={isLoading}
        rows={data}
        empty={<EmptyState icon={Layers} title="No mass inspections yet" />}
        columns={[
          { header: 'Exercise', cell: (r: R) => <span className="block"><span className="font-semibold">{r.title}</span><span className="block text-xs text-muted-foreground">Started {date(r.createdAt)}</span></span> },
          { header: 'Documents due', cell: (r: R) => <span className="text-xs">{date(r.docsDue) || '—'}</span> },
          { header: 'Inspection', cell: (r: R) => <span className="text-xs">{date(r.inspectionDate) || '—'}</span> },
          { header: 'Staged', align: 'right', cell: (r: R) => <span className="font-mono text-sm font-bold">{num(r.staged)}</span> },
          {
            header: 'Progress',
            cell: (r: R) => (
              <span className="flex flex-wrap gap-1">
                <Badge tone="warning" dot={false}>{num(Number(r.awaitingDocs ?? 0))} awaiting docs</Badge>
                <Badge tone="info" dot={false}>{num(Number(r.toInspect ?? 0))} to inspect</Badge>
                <Badge tone="success" dot={false}>{num(Number(r.passed ?? 0))} passed</Badge>
                <Badge tone="danger" dot={false}>{num(Number(r.failed ?? 0))} failed</Badge>
              </span>
            ),
          },
          { header: '', align: 'right', cell: (r: R) => <Button size="sm" variant="outline" onClick={() => onOpen(r.id)}>Open</Button> },
        ]}
      />
    </>
  )
}

type XIn = z.input<typeof inspectionExerciseSchema>

function ExerciseDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors } } = useForm<XIn>({ resolver: zodResolver(inspectionExerciseSchema) })
  useEffect(() => {
    if (open) (setError(null), reset({ title: `${new Date().getFullYear()} vehicle inspection`, docsDue: '', inspectionDate: '', notes: '' }))
  }, [open, reset])
  const save = useSave((v: XIn) => api.post<{ staged: number }>('/vehicles/exercises', v), {
    invalidate: ['vehicles'],
    success: (r) => `${r.staged} vehicles staged; their owners have been asked for documents`,
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Start a mass inspection"
      description="Every active vehicle without an inspection in progress gets one, and its owner is asked for documents."
      submitLabel="Stage inspections"
      busy={save.isPending}
      error={error}
      onSubmit={handleSubmit((v) => save.mutate(v))}
    >
      <Field label="Title" required error={errors.title?.message} className="sm:col-span-2">
        <Input {...register('title')} />
      </Field>
      <Field label="Documents due by">
        <Input type="date" {...register('docsDue')} />
      </Field>
      <Field label="Inspection date">
        <Input type="date" {...register('inspectionDate')} />
      </Field>
      <Field label="Notes" className="sm:col-span-2">
        <Textarea rows={2} {...register('notes')} />
      </Field>
    </FormDialog>
  )
}

// ---------------------------------------------------------------- Passes

function PassesTab() {
  const canEdit = useCan('vehicles', 'edit')
  const canManage = useCan('vehicles', 'manage')
  const { confirm, dialog } = useConfirm()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('ACTIVE')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(false)
  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', 'passes', { q, category, status, page }],
    queryFn: () => api.get<Page<R>>('/vehicles/passes', { q, category, status, page }),
    placeholderData: keepPreviousData,
  })
  const revoke = useSave((id: number) => api.post(`/vehicles/passes/${id}/revoke`), { invalidate: ['vehicles'], success: 'Pass revoked' })
  return (
    <>
      {dialog}
      <PassDialog open={open} onClose={() => setOpen(false)} />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Pass number, plate, buyer or staff…" />
        <FilterSelect label="Category" value={category} onChange={(v) => (setCategory(v), setPage(1))} options={Object.entries(PASS_CATEGORY_LABELS).map(([value, label]) => ({ value, label }))} />
        <FilterSelect label="Status" value={status} onChange={(v) => (setStatus(v), setPage(1))} options={[{ value: 'ACTIVE', label: 'Valid' }, { value: 'EXPIRED', label: 'Expired' }, { value: 'REVOKED', label: 'Revoked' }]} />
        {canEdit && (
          <Button className="ml-auto" onClick={() => setOpen(true)}>
            <IdCard /> Issue a pass
          </Button>
        )}
      </Toolbar>
      <DataTable
        loading={isLoading}
        rows={data?.data}
        empty={<EmptyState icon={IdCard} title="No passes" />}
        columns={[
          { header: 'Pass', cell: (r: R) => <span className="block"><span className="font-mono text-sm font-bold">{r.passNo}</span><span className="block text-xs text-muted-foreground">{PASS_CATEGORY_LABELS[r.category]}</span></span> },
          { header: 'Vehicle', cell: (r: R) => <span className="block"><span className="font-mono text-sm">{r.plateNo}</span><span className="block text-xs text-muted-foreground">{[r.make, r.model].filter(Boolean).join(' ')}</span></span> },
          {
            header: 'Holder',
            cell: (r: R) =>
              r.category === 'PERSONAL' && r.staffNo ? (
                <StaffCell staffNo={r.staffNo} name={properName(r.staffName) ?? r.staffName} />
              ) : (
                <span className="block text-sm">
                  <span className="font-semibold">{r.buyerName}</span>
                  <span className="block text-xs text-muted-foreground">{[r.buyerOrg, r.buyerPhone].filter(Boolean).join(' · ')}</span>
                </span>
              ),
          },
          { header: 'Issued', cell: (r: R) => <span className="text-xs whitespace-nowrap">{date(r.issuedAt)}{r.validUntil && <span className="block text-muted-foreground">to {date(r.validUntil)}</span>}</span> },
          { header: 'Amount', align: 'right', cell: (r: R) => <span className="font-mono text-xs">{r.amount != null ? `GHS ${Number(r.amount).toFixed(2)}` : '—'}</span> },
          { header: 'Status', cell: (r: R) => <Badge tone={r.status === 'ACTIVE' ? 'success' : r.status === 'EXPIRED' ? 'warning' : 'danger'}>{r.status === 'ACTIVE' ? 'Valid' : r.status === 'EXPIRED' ? 'Expired' : 'Revoked'}</Badge> },
          {
            header: '',
            align: 'right',
            cell: (r: R) =>
              canManage && r.status === 'ACTIVE' ? (
                <Button size="sm" variant="ghost" onClick={() => confirm({ title: `Revoke pass ${r.passNo}?`, confirmLabel: 'Revoke', danger: true, onConfirm: () => revoke.mutateAsync(r.id) })}>
                  <Ban /> Revoke
                </Button>
              ) : null,
          },
        ]}
      />
      {data && data.total > data.pageSize && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
    </>
  )
}

type PIn = z.input<typeof vehiclePassSchema>

function PassDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const vehicles = useQuery({ queryKey: ['vehicles', 'list', 'pass-picker'], queryFn: () => api.get<Page<R>>('/vehicles', { status: 'ACTIVE', pageSize: 1000 }), enabled: open })
  const { register, control, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<PIn>({ resolver: zodResolver(vehiclePassSchema) })
  useEffect(() => {
    if (!open) return
    setError(null)
    const y = new Date().getFullYear()
    reset({ category: 'PERSONAL', vehicleId: '', staffNo: '', buyerName: '', buyerPhone: '', buyerOrg: '', plateNo: '', amount: '', issuedAt: new Date().toISOString().slice(0, 10), validUntil: `${y}-12-31`, remarks: '' } as PIn)
  }, [open, reset])
  const save = useSave((v: PIn) => api.post<{ passNo: string }>('/vehicles/passes', v), {
    invalidate: ['vehicles'],
    success: (r) => `Pass ${r.passNo} issued`,
    onDone: onClose,
    onError: setError,
  })
  const category = watch('category')
  const options = (vehicles.data?.data ?? []).map((v) => ({ value: Number(v.id), label: `${v.plateNo} · ${[v.make, v.model].filter(Boolean).join(' ')}`, hint: properName(v.ownerFullName ?? v.ownerName) ?? undefined }))
  return (
    <FormDialog wide open={open} onOpenChange={(o) => !o && onClose()} title="Issue a vehicle pass" description="The pass number is generated when you save." busy={save.isPending} error={error} onSubmit={handleSubmit((v) => save.mutate(v))}>
      <Field label="Category" required>
        <NativeSelect {...register('category')}>
          <option value="PERSONAL">Personal (staff)</option>
          <option value="COMMERCIAL">Commercial (buyer)</option>
        </NativeSelect>
      </Field>
      <Field label="Registered vehicle" hint="Or enter a number plate below">
        <Controller
          control={control}
          name="vehicleId"
          render={({ field }) => (
            <Combobox
              options={options}
              loading={vehicles.isLoading}
              value={(field.value as number) || null}
              onChange={(v) => {
                field.onChange(v ?? '')
                const picked = vehicles.data?.data.find((x) => Number(x.id) === v)
                if (picked?.ownerStaffNo && category === 'PERSONAL') setValue('staffNo', picked.ownerStaffNo)
              }}
              placeholder="Choose an active vehicle…"
            />
          )}
        />
      </Field>
      {category === 'PERSONAL' ? (
        <Field label="Staff member" required error={errors.staffNo?.message}>
          <Controller control={control} name="staffNo" render={({ field }) => <StaffField value={(field.value as number) || null} onChange={(v) => field.onChange(v ?? '')} />} />
        </Field>
      ) : (
        <>
          <Field label="Buyer’s name" required error={errors.buyerName?.message}>
            <Input {...register('buyerName')} />
          </Field>
          <Field label="Buyer’s phone">
            <Input {...register('buyerPhone')} />
          </Field>
          <Field label="Company / organisation">
            <Input {...register('buyerOrg')} />
          </Field>
        </>
      )}
      <Field label="Number plate" error={errors.plateNo?.message} hint="For a vehicle that is not registered">
        <Input {...register('plateNo')} className="font-mono uppercase" />
      </Field>
      <Field label="Amount paid (GHS)">
        <Input type="number" min={0} step="0.01" {...register('amount')} />
      </Field>
      <Field label="Issued on" required error={errors.issuedAt?.message}>
        <Input type="date" {...register('issuedAt')} />
      </Field>
      <Field label="Valid until">
        <Input type="date" {...register('validUntil')} />
      </Field>
      <Field label="Remarks" className="sm:col-span-2">
        <Textarea rows={2} {...register('remarks')} />
      </Field>
    </FormDialog>
  )
}

// A staff member's vehicles: their registrations, inspections staged for them
// (upload road-worthiness and insurance proof here) and their campus passes.
import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Bike, Car, ClipboardCheck, FileText, IdCard, Pencil, Plus, Upload } from 'lucide-react'
import { cn } from '@hrms/ui'
import { api } from '#/lib/api-client'
import { date, dateTime } from '#/lib/format'
import { vehicleSchema } from '#/lib/schemas'
import { DOCS_STATUS_LABELS, INSPECTION_STATUS_LABELS, PASS_CATEGORY_LABELS, VEHICLE_TYPE_LABELS, VERDICT_LABELS } from '#/lib/vehicles'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardBody, CardHeader } from '#/components/ui/card'
import { FileField } from '#/components/admin/file-upload'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { VehicleFields } from '#/components/vehicles/vehicle-fields'

export const Route = createFileRoute('/portal/vehicles')({ component: MyVehicles })

type R = Record<string, any>
type Data = { vehicles: Array<R>; inspections: Array<R>; passes: Array<R> }

function MyVehicles() {
  const [editing, setEditing] = useState<R | null | undefined>(undefined)
  const [uploading, setUploading] = useState<R | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['portal', 'vehicles'], queryFn: () => api.get<Data>('/portal/vehicles') })
  const open = (data?.inspections ?? []).filter((i) => i.status === 'STAGED' || i.status === 'DOCS_SUBMITTED')
  const done = (data?.inspections ?? []).filter((i) => i.status === 'INSPECTED')
  return (
    <>
      <RegisterDialog row={editing} onClose={() => setEditing(undefined)} />
      <DocumentsDialog inspection={uploading} onClose={() => setUploading(null)} />
      <PageHeader
        eyebrow="Staff services"
        title="Vehicles"
        description="Register the vehicles you bring to campus, upload documents when an inspection is scheduled, and see your UCC vehicle passes."
        actions={
          <Button onClick={() => setEditing(null)}>
            <Plus /> Register a vehicle
          </Button>
        }
      />
      {isLoading ? (
        <CardSkeleton />
      ) : (
        <div className="space-y-5">
          {open.map((i) => (
            <div key={i.id} className={cn('flex flex-wrap items-center gap-4 rounded-2xl border px-5 py-4', i.status === 'STAGED' ? 'border-warning/40 bg-warning-light/60' : 'bg-primary-soft/40')}>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-primary shadow-sm">
                <ClipboardCheck className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-slate-900">
                  Inspection of {i.plateNo} {i.exerciseTitle ? `· ${i.exerciseTitle}` : ''}
                </span>
                <span className="block text-sm text-slate-600">
                  {i.status === 'STAGED'
                    ? `Upload your road-worthiness and insurance certificates${i.docsDue ? ` by ${date(i.docsDue, 'long')}` : ''}.${i.docsStatus === 'REJECTED' ? ' Your last upload could not be verified.' : ''}`
                    : `Documents submitted ${dateTime(i.docsSubmittedAt)} — ${DOCS_STATUS_LABELS[i.docsStatus]?.toLowerCase()}.`}
                  {i.scheduledDate ? ` Inspection: ${date(i.scheduledDate, 'long')}.` : ''}
                </span>
                {i.remarks && i.docsStatus === 'REJECTED' && <span className="mt-1 block text-sm text-destructive">{i.remarks}</span>}
              </span>
              <Button variant={i.status === 'STAGED' ? 'default' : 'outline'} onClick={() => setUploading(i)}>
                <Upload /> {i.status === 'STAGED' ? 'Upload documents' : 'Replace documents'}
              </Button>
            </div>
          ))}

          {!data?.vehicles.length ? (
            <EmptyState icon={Car} title="No vehicles registered" description="Register the vehicles you bring to campus. HR approves them and schedules inspections." action={<Button variant="outline" onClick={() => setEditing(null)}><Plus /> Register a vehicle</Button>} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.vehicles.map((v) => (
                <Card key={v.id} className="overflow-hidden">
                  <div className="flex items-center gap-3 bg-gradient-to-br from-primary to-primary/80 px-5 py-4 text-white">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-white/15">{v.vehicleType === 'MOTOR' || v.vehicleType === 'BICYCLE' ? <Bike className="size-5" /> : <Car className="size-5" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-lg font-bold tracking-wider">{v.plateNo}</span>
                      <span className="block truncate text-xs text-white/75">{[VEHICLE_TYPE_LABELS[v.vehicleType], v.make, v.model, v.color].filter(Boolean).join(' · ')}</span>
                    </span>
                    <Badge tone={v.status === 'ACTIVE' ? 'success' : 'warning'}>{v.status === 'ACTIVE' ? 'Active' : 'Awaiting HR'}</Badge>
                  </div>
                  <CardBody className="space-y-2 text-sm">
                    <p className="flex justify-between gap-2"><span className="text-muted-foreground">Engine</span><span>{v.engineCapacity || '—'}</span></p>
                    <p className="flex justify-between gap-2"><span className="text-muted-foreground">Chassis</span><span className="font-mono text-xs">{v.chassisNo || '—'}</span></p>
                    <p className="flex justify-between gap-2"><span className="text-muted-foreground">Documents in the name of</span><span className="truncate">{v.ownerName}</span></p>
                    <p className="flex justify-between gap-2"><span className="text-muted-foreground">Last inspected</span><span>{v.lastInspected ? date(v.lastInspected) : 'Never'}</span></p>
                    <p className="flex justify-between gap-2"><span className="text-muted-foreground">Vehicle pass</span><span className="font-mono text-xs font-semibold">{v.passNo || '—'}</span></p>
                    {v.status === 'INACTIVE' && (
                      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => setEditing(v)}>
                        <Pencil /> Edit registration
                      </Button>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}

          {(done.length > 0 || (data?.passes.length ?? 0) > 0) && (
            <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <Card>
                <CardHeader title="Inspection history" />
                <CardBody>
                  {!done.length ? (
                    <p className="text-sm text-muted-foreground">No inspections completed yet.</p>
                  ) : (
                    <ul className="divide-y">
                      {done.map((i) => (
                        <li key={i.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                          <span className="min-w-0">
                            <span className="block font-semibold">{i.plateNo} · {dateTime(i.inspectedAt)}</span>
                            <span className="block text-xs text-muted-foreground">By {i.inspectedBy}{i.remarks ? ` — ${i.remarks}` : ''}</span>
                          </span>
                          <Badge tone={i.verdict === 'PASSED' ? 'success' : 'danger'}>{VERDICT_LABELS[i.verdict]}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="My vehicle passes" />
                <CardBody>
                  {!data?.passes.length ? (
                    <p className="text-sm text-muted-foreground">No passes issued to you yet.</p>
                  ) : (
                    <ul className="divide-y">
                      {data.passes.map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <span className="flex items-center gap-3">
                            <IdCard className="size-4 text-primary" />
                            <span>
                              <span className="block font-mono font-bold">{p.passNo}</span>
                              <span className="block text-xs text-muted-foreground">{p.plateNo} · {PASS_CATEGORY_LABELS[p.category]}{p.validUntil ? ` · until ${date(p.validUntil)}` : ''}</span>
                            </span>
                          </span>
                          <Badge tone={p.status === 'ACTIVE' ? 'success' : p.status === 'EXPIRED' ? 'warning' : 'danger'}>{p.status === 'ACTIVE' ? 'Valid' : p.status === 'EXPIRED' ? 'Expired' : 'Revoked'}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            </div>
          )}
        </div>
      )}
    </>
  )
}

type In = z.input<typeof vehicleSchema>

function RegisterDialog({ row, onClose }: { row: R | null | undefined; onClose: () => void }) {
  const open = row !== undefined
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors } } = useForm<In>({ resolver: zodResolver(vehicleSchema) })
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
      ownerName: row?.ownerName ?? '',
      applicationDate: '',
      status: 'INACTIVE',
      ownerStaffNo: '',
    } as In)
  }, [open, row, reset])
  const save = useSave((v: In) => (row ? api.put(`/portal/vehicles/${row.id}`, v) : api.post('/portal/vehicles', v)), {
    invalidate: ['portal'],
    success: row ? 'Registration updated' : 'Vehicle registered; HR will review it',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      wide
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={row ? `Edit ${row.plateNo}` : 'Register a vehicle'}
      description="As on your vehicle documents. The application date is today; HR reviews the registration and may schedule an inspection."
      submitLabel={row ? 'Save changes' : 'Register'}
      busy={save.isPending}
      error={error}
      onSubmit={handleSubmit((v) => save.mutate(v))}
    >
      <VehicleFields register={register} errors={errors} />
    </FormDialog>
  )
}

function DocumentsDialog({ inspection, onClose }: { inspection: R | null; onClose: () => void }) {
  const [roadworthy, setRoadworthy] = useState<{ url: string | null; name: string | null }>({ url: null, name: null })
  const [insurance, setInsurance] = useState<{ url: string | null; name: string | null }>({ url: null, name: null })
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!inspection) return
    setError(null)
    setRoadworthy({ url: inspection.roadworthyDoc ?? null, name: inspection.roadworthyDoc ? 'Road-worthiness certificate' : null })
    setInsurance({ url: inspection.insuranceDoc ?? null, name: inspection.insuranceDoc ? 'Insurance certificate' : null })
  }, [inspection])
  const save = useSave(() => api.post(`/portal/vehicles/inspections/${inspection!.id}/documents`, { roadworthyDoc: roadworthy.url ?? '', insuranceDoc: insurance.url ?? '' }), {
    invalidate: ['portal'],
    success: 'Documents submitted for verification',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      open={Boolean(inspection)}
      onOpenChange={(o) => !o && onClose()}
      title={`Documents for ${inspection?.plateNo ?? ''}`}
      description="Upload clear PDF copies. The inspector verifies them before the physical inspection."
      submitLabel="Submit documents"
      busy={save.isPending}
      error={error}
      onSubmit={(e) => {
        e.preventDefault()
        if (!roadworthy.url || !insurance.url) return setError('Upload both certificates.')
        save.mutate(undefined)
      }}
    >
      <Field label="Road-worthiness certificate" required className="sm:col-span-2">
        <FileField accept=".pdf,application/pdf" endpoint="/portal/files" value={roadworthy} onChange={(f) => setRoadworthy({ url: f.url, name: f.name })} />
      </Field>
      <Field label="Insurance certificate" required className="sm:col-span-2">
        <FileField accept=".pdf,application/pdf" endpoint="/portal/files" value={insurance} onChange={(f) => setInsurance({ url: f.url, name: f.name })} />
      </Field>
      <p className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
        <FileText className="size-3.5" /> Status after you submit: {INSPECTION_STATUS_LABELS.DOCS_SUBMITTED?.toLowerCase()}.
      </p>
    </FormDialog>
  )
}

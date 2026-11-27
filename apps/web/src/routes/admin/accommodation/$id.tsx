// Modules → Accommodation → an application: the form as filled in, and HR's
// assessment (the points checked head by head) and decision.
import { useEffect } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Gavel, KeyRound, Printer, Save } from 'lucide-react'
import { APARTMENT_LABELS, APARTMENT_TYPES, CATEGORY_INFO, POINT_HEADS, STATUS_LABELS, accommodationAssessSchema } from '#/lib/accommodation'
import { api } from '#/lib/api-client'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Field, errorAt } from '#/components/admin/form'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { useCan } from '#/components/admin/session'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { AccommodationStatusBadge, ApplicationDetails } from '#/components/accommodation/application-view'
import type { Application } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/admin/accommodation/$id')({ component: ApplicationPage })

type In = z.input<typeof accommodationAssessSchema>

function ApplicationPage() {
  const { id } = Route.useParams()
  const { data: a, isLoading } = useQuery({ queryKey: ['accommodation', Number(id)], queryFn: () => api.get<Application>(`/accommodation/${id}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!a) return <EmptyState title="Application not found" />
  return (
    <>
      <PageHeader
        back={{ to: '/admin/accommodation', label: 'Accommodation' }}
        eyebrow={`${CATEGORY_INFO[a.category].label} · application #${a.id}`}
        title={<StaffCell link staffNo={a.staffNo} name={a.fullName} sub={[a.designation, a.unitName].filter(Boolean).join(' · ')} />}
        meta={<AccommodationStatusBadge status={a.status} />}
        actions={
          <Button variant="outline" onClick={() => window.open(`/print/accommodation/${a.id}`, '_blank')}>
            <Printer /> Print application
          </Button>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <ApplicationDetails a={a} />
        <Assessment a={a} />
      </div>
    </>
  )
}

function Assessment({ a }: { a: Application }) {
  const canEdit = useCan('accommodation', 'edit')
  const start = a.assessedPoints ?? a.claimedPoints
  const form = useForm<In>({
    resolver: zodResolver(accommodationAssessSchema),
    defaultValues: {
      points: { status: start.status, service: start.service, accommodation: start.accommodation, family: start.family, duty: a.category === 'SS' ? 0 : start.duty },
      status: a.status === 'WITHDRAWN' ? 'SUBMITTED' : a.status,
      allocation: {
        type: a.allocation?.type ?? '',
        house: a.allocation?.house ?? a.preferences[0] ?? '',
        block: a.allocation?.block ?? '',
        location: a.allocation?.location ?? '',
        bedrooms: a.allocation?.bedrooms ?? '',
        allocatedOn: a.allocation?.allocatedOn ?? new Date().toISOString().slice(0, 10),
        occupyBy: a.allocation?.occupyBy ?? '',
        rent: a.allocation?.rent ?? '',
        notes: a.allocation?.notes ?? '',
      },
      remark: a.hrRemark ?? '',
    },
  })
  const { register, control, handleSubmit, formState, reset } = form
  const v = useWatch({ control })
  const total = Object.values(v.points ?? {}).reduce((t: number, n) => t + (Number(n) || 0), 0)
  const save = useSave((d: In) => api.put<{ total: number }>(`/accommodation/${a.id}/assess`, d), {
    invalidate: ['accommodation'],
    success: (r) => `Assessment saved: ${r.total} points.`,
  })
  useEffect(() => {
    if (save.isSuccess) reset(form.getValues())
  }, [save.isSuccess, reset, form])
  const locked = !canEdit || a.status === 'WITHDRAWN'
  return (
    <aside className="xl:sticky xl:top-6 xl:self-start">
      <form onSubmit={handleSubmit((d) => save.mutate(d))} className="overflow-hidden rounded-2xl border bg-white shadow-xs">
        <div className="flex items-center gap-3 border-b bg-gradient-to-br from-primary-soft/70 to-white px-5 py-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
            <Gavel className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">HR assessment</p>
            <p className="text-xs text-muted-foreground">Check each head against the form’s rules. {a.claimedPoints.total} claimed.</p>
          </div>
        </div>
        <fieldset disabled={locked} className="space-y-5 p-5">
          {a.status === 'WITHDRAWN' && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-muted-foreground">Withdrawn by the staff member.</p>}
          <div className="space-y-2.5">
            {POINT_HEADS[a.category].map((h) => (
              <div key={h.key} className="flex items-center gap-3">
                <label htmlFor={`pt-${h.key}`} className="flex-1 text-sm text-slate-700">
                  {h.label}
                  <span className="block text-[0.68rem] text-muted-foreground">Claimed {a.claimedPoints[h.key]}</span>
                </label>
                <Input id={`pt-${h.key}`} type="number" min={0} className="w-20 text-right font-mono" {...register(`points.${h.key}`)} />
              </div>
            ))}
            <div className="flex items-center justify-between border-t pt-3 text-sm font-bold">
              <span>Total</span>
              <span className="font-mono text-lg">{total}</span>
            </div>
          </div>
          <Field label="Stage" htmlFor="as-status">
            <NativeSelect id="as-status" {...register('status')}>
              {(['SUBMITTED', 'UNDER_REVIEW', 'ALLOCATED', 'NOT_ALLOCATED'] as const).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {v.status === 'ALLOCATED' && (
            <div className="overflow-hidden rounded-xl border border-emerald-200">
              <p className="flex items-center gap-2 border-b border-emerald-100 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-800">
                <KeyRound className="size-4" /> Apartment allocated
              </p>
              <div className="grid grid-cols-2 gap-3 p-3.5">
                <Field label="Kind" htmlFor="al-type" required error={errorAt(formState.errors, 'allocation.type')}>
                  <NativeSelect id="al-type" {...register('allocation.type')}>
                    <option value="">Choose…</option>
                    {APARTMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {APARTMENT_LABELS[t]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Number" htmlFor="al-house" required error={errorAt(formState.errors, 'allocation.house')}>
                  <Input id="al-house" list="as-prefs" placeholder="e.g. 14" {...register('allocation.house')} />
                  <datalist id="as-prefs">
                    {a.preferences.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Block / building" htmlFor="al-block">
                  <Input id="al-block" placeholder="e.g. Block B" {...register('allocation.block')} />
                </Field>
                <Field label="Bedrooms" htmlFor="al-beds" error={errorAt(formState.errors, 'allocation.bedrooms')}>
                  <Input id="al-beds" type="number" min={0} max={20} {...register('allocation.bedrooms')} />
                </Field>
                <Field label="Location / estate" htmlFor="al-loc" required className="col-span-2" error={errorAt(formState.errors, 'allocation.location')}>
                  <Input id="al-loc" placeholder="e.g. Science Village, North Campus" {...register('allocation.location')} />
                </Field>
                <Field label="Allocated on" htmlFor="al-on" required error={errorAt(formState.errors, 'allocation.allocatedOn')}>
                  <Input id="al-on" type="date" {...register('allocation.allocatedOn')} />
                </Field>
                <Field label="Take it up by" htmlFor="al-by" error={errorAt(formState.errors, 'allocation.occupyBy')}>
                  <Input id="al-by" type="date" {...register('allocation.occupyBy')} />
                </Field>
                <Field label="Monthly rent / deduction (GH₵)" htmlFor="al-rent" className="col-span-2" error={errorAt(formState.errors, 'allocation.rent')}>
                  <Input id="al-rent" type="number" min={0} step="0.01" placeholder="Optional" {...register('allocation.rent')} />
                </Field>
                <Field label="Conditions / notes" htmlFor="al-notes" className="col-span-2" hint="Key collection, furnishing, utilities… Shown to the staff member.">
                  <Textarea id="al-notes" rows={2} className="min-h-0" {...register('allocation.notes')} />
                </Field>
              </div>
            </div>
          )}
          <Field label="Remark" htmlFor="as-remark" hint="Shown to the staff member.">
            <Textarea id="as-remark" rows={3} className="min-h-0" {...register('remark')} />
          </Field>
          {!locked && (
            <Button type="submit" className="w-full" disabled={save.isPending}>
              <Save /> Save assessment
            </Button>
          )}
          <p className="text-[0.7rem] leading-snug text-muted-foreground">
            Moving the stage to Under review, Allocated or Not allocated tells the staff member in their portal inbox. Under review stops them changing or withdrawing it.
          </p>
        </fieldset>
      </form>
    </aside>
  )
}

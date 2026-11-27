// Modules → Awards → a nomination: the form as submitted, other nominations of
// the same nominee this year, and HR's decision.
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Gavel, Printer, Save } from 'lucide-react'
import { NOMINATION_LABELS, nominationDecisionSchema } from '#/lib/nominations'
import { api } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Field } from '#/components/admin/form'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { useCan } from '#/components/admin/session'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { NominationStatusBadge, NominationView } from '#/components/nominations/nomination-view'
import type { Nomination } from '#/components/nominations/nomination-view'

export const Route = createFileRoute('/admin/awards/$id')({ component: NominationPage })

type In = z.input<typeof nominationDecisionSchema>

function NominationPage() {
  const { id } = Route.useParams()
  const { data: n, isLoading } = useQuery({ queryKey: ['nominations', Number(id)], queryFn: () => api.get<Nomination>(`/nominations/${id}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!n) return <EmptyState title="Nomination not found" />
  return (
    <>
      <PageHeader
        back={{ to: '/admin/awards', label: 'Awards' }}
        eyebrow={`Nomination #${n.id} · ${n.year} · ${n.areaTitle}`}
        title={<StaffCell link staffNo={n.nomineeStaffNo} name={n.nomineeName} sub={[n.nomineeRank, n.nomineeUnit].filter(Boolean).join(' · ')} />}
        meta={<NominationStatusBadge status={n.status} />}
        actions={
          <Button variant="outline" onClick={() => window.open(`/print/nomination/${n.id}`, '_blank')}>
            <Printer /> Print nomination form
          </Button>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <NominationView n={n} fileHref={(path) => path} />
        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Decision n={n} />
          {n.others?.length > 0 && (
            <div className="rounded-2xl border bg-white">
              <p className="border-b px-5 py-3 text-sm font-bold text-slate-900">Other nominations of {n.nomineeName} in {n.year}</p>
              <ul className="divide-y">
                {n.others.map((o: Record<string, any>) => (
                  <li key={o.id}>
                    <Link to="/admin/awards/$id" params={{ id: String(o.id) }} className="block px-5 py-2.5 text-sm hover:bg-slate-50">
                      <span className="block font-medium text-slate-800">{o.areaTitle}</span>
                      <span className="block text-xs text-muted-foreground">
                        by {o.nominatorName} · {date(o.createdAt)} · {NOMINATION_LABELS[o.status as keyof typeof NOMINATION_LABELS]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}

function Decision({ n }: { n: Nomination }) {
  const canEdit = useCan('awards', 'edit')
  const { register, control, handleSubmit, formState } = useForm<In>({
    resolver: zodResolver(nominationDecisionSchema),
    defaultValues: {
      status: n.status === 'WITHDRAWN' ? 'SUBMITTED' : n.status,
      remark: n.hrRemark ?? '',
      awardTitle: n.awardTitle ?? `${n.areaTitle} ${n.year}`,
      awardedOn: n.awardedOn ? String(n.awardedOn).slice(0, 10) : new Date().toISOString().slice(0, 10),
    },
  })
  const status = useWatch({ control, name: 'status' })
  const save = useSave((d: In) => api.put(`/nominations/${n.id}/decision`, d), { invalidate: ['nominations'], success: 'Decision saved' })
  const locked = !canEdit || n.status === 'WITHDRAWN'
  return (
    <form onSubmit={handleSubmit((d) => save.mutate(d))} className="overflow-hidden rounded-2xl border bg-white shadow-xs">
      <div className="flex items-center gap-3 border-b bg-gradient-to-br from-primary-soft/70 to-white px-5 py-4">
        <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
          <Gavel className="size-5" />
        </span>
        <div>
          <p className="text-sm font-bold text-slate-900">HR decision</p>
          <p className="text-xs text-muted-foreground">{n.decidedAt ? `Last by ${n.decidedByName ?? 'HR'}, ${date(n.decidedAt)}` : 'Not reviewed yet'}</p>
        </div>
      </div>
      <fieldset disabled={locked} className="space-y-4 p-5">
        {n.status === 'WITHDRAWN' && <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-muted-foreground">Withdrawn by the nominator.</p>}
        <Field label="Stage" htmlFor="d-status">
          <NativeSelect id="d-status" {...register('status')}>
            {(['SUBMITTED', 'SHORTLISTED', 'AWARDED', 'NOT_SELECTED'] as const).map((s) => (
              <option key={s} value={s}>
                {NOMINATION_LABELS[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {status === 'AWARDED' && (
          <>
            <Field label="Award conferred" htmlFor="d-award" required error={formState.errors.awardTitle?.message}>
              <Input id="d-award" {...register('awardTitle')} />
            </Field>
            <Field label="Date of award" htmlFor="d-on" required error={formState.errors.awardedOn?.message as string | undefined}>
              <Input id="d-on" type="date" {...register('awardedOn')} />
            </Field>
          </>
        )}
        <Field label="Remark" htmlFor="d-remark" hint="Shown to the nominator.">
          <Textarea id="d-remark" rows={3} className="min-h-0" {...register('remark')} />
        </Field>
        {!locked && (
          <Button type="submit" className="w-full" disabled={save.isPending}>
            <Save /> Save decision
          </Button>
        )}
        <p className="text-[0.7rem] leading-snug text-muted-foreground">
          The nominator is told in their portal inbox when the nomination is shortlisted, awarded or not selected. The nominee is told only when they are awarded.
        </p>
      </fieldset>
    </form>
  )
}

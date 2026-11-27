// Forms → Award nomination → Nominate (or change a nomination still
// SUBMITTED, ?id=): the Staff Reward and Recognition Nomination Form.
import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Award, Loader2, Plus, Search, Send, Trash2, UserRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@hrms/ui'
import { ELIGIBLE_LABELS, nominationSchema } from '#/lib/nominations'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { RichTextEditor } from '#/components/ui/rich-text-editor'
import { FileField } from '#/components/admin/file-upload'
import { Field, errorAt } from '#/components/admin/form'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { NOMINATIONS_KEY } from '#/components/nominations/nomination-view'
import type { Nomination } from '#/components/nominations/nomination-view'
import type { NominationsData } from './index'

export const Route = createFileRoute('/portal/forms/nominations/new')({
  validateSearch: z.object({ id: z.coerce.number().int().positive().optional() }),
  head: () => ({ meta: [{ title: 'Nominate a colleague · Staff portal · UCC HRMS' }] }),
  component: NominatePage,
})

type In = z.input<typeof nominationSchema>
type Person = { staffNo: number; fullName: string; rank: string; unit: string; phone?: string; email?: string; staffGroup?: string }

function NominatePage() {
  const { id } = Route.useSearch()
  const home = useQuery({ queryKey: NOMINATIONS_KEY, queryFn: () => api.get<NominationsData>('/portal/nominations') })
  const existing = useQuery({ queryKey: [...NOMINATIONS_KEY, id], queryFn: () => api.get<Nomination>(`/portal/nominations/${id}`), enabled: Boolean(id) })
  if (home.isLoading || (id && existing.isLoading) || !home.data) return <CardSkeleton />
  if (existing.data && existing.data.status !== 'SUBMITTED') return <EmptyState title="This nomination can no longer be changed" description="The Directorate of Human Resource has taken it up." />
  return <NominationForm home={home.data} existing={existing.data ?? null} />
}

function NominationForm({ home, existing }: { home: NominationsData; existing: Nomination | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = home.nominator
  const [nominee, setNominee] = useState<Person | null>(
    existing ? { staffNo: existing.nomineeStaffNo, fullName: existing.nomineeName, rank: existing.nomineeRank ?? '', unit: existing.nomineeUnit ?? '' } : null,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { register, control, handleSubmit, setValue, formState } = useForm<In>({
    resolver: zodResolver(nominationSchema),
    defaultValues: existing
      ? {
          nomineeStaffNo: existing.nomineeStaffNo,
          areaId: existing.areaId ?? '',
          areaOther: existing.areaId ? '' : existing.areaTitle,
          nomineePhone: existing.nomineePhone ?? '',
          nomineeEmail: existing.nomineeEmail ?? '',
          nominatorPhone: existing.nominatorPhone ?? me.phone ?? '',
          justification: existing.justification,
          attachments: existing.attachments,
          consent: false,
        }
      : { nomineeStaffNo: '' as never, areaId: '', areaOther: '', nomineePhone: '', nomineeEmail: '', nominatorPhone: me.phone ?? '', justification: '', attachments: [], consent: false },
  })
  const errors = formState.errors
  const attachments = useFieldArray({ control, name: 'attachments' })
  const areaId = useWatch({ control, name: 'areaId' })
  const area = home.areas.find((a) => Number(a.id) === Number(areaId))
  const [otherArea, setOtherArea] = useState(Boolean(existing && !existing.areaId) || home.areas.length === 0)

  const pick = async (p: Person) => {
    setNominee(p)
    setValue('nomineeStaffNo', p.staffNo, { shouldValidate: true })
    try {
      const full = await api.get<Person>(`/portal/nominations/staff/${p.staffNo}`)
      setNominee(full)
      setValue('nomineePhone', full.phone ?? '')
      setValue('nomineeEmail', full.email ?? '')
    } catch {
      /* the particulars are filled from the record on saving anyway */
    }
  }

  const submit = handleSubmit(async (d) => {
    setBusy(true)
    setError(null)
    try {
      const r = existing ? await api.put<{ id: number }>(`/portal/nominations/${existing.id}`, d) : await api.post<{ id: number }>('/portal/nominations', d)
      await queryClient.invalidateQueries({ queryKey: NOMINATIONS_KEY })
      toast.success(existing ? 'Nomination updated.' : 'Nomination sent to the Directorate of Human Resource.')
      await navigate({ to: '/portal/forms/nominations/$id', params: { id: String(r.id) } })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  })

  return (
    <>
      <PageHeader
        back={{ to: '/portal/forms/nominations', label: 'Award nomination' }}
        eyebrow="Directorate of Human Resource"
        title={existing ? `Change nomination #${existing.id}` : 'Staff Reward and Recognition Nomination'}
        description="Nominate a colleague whose work deserves recognition. The nominee does not see your nomination."
      />
      <form onSubmit={submit} className="space-y-6">
        <Section title="Nominee (awardee)" hint="Search for the colleague by name or staff number.">
          {nominee ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary-soft/40 p-4">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
                  <UserRound className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900">
                    {nominee.fullName} <span className="font-mono text-xs font-normal text-muted-foreground">({nominee.staffNo})</span>
                  </p>
                  <p className="text-sm text-slate-600">{[nominee.rank, nominee.unit].filter(Boolean).join(' · ')}</p>
                </div>
                {!existing && (
                  <Button type="button" variant="outline" size="sm" onClick={() => (setNominee(null), setValue('nomineeStaffNo', '' as never))}>
                    <X /> Change
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nominee’s telephone no." htmlFor="nomineePhone">
                  <Input id="nomineePhone" {...register('nomineePhone')} />
                </Field>
                <Field label="E-mail" htmlFor="nomineeEmail">
                  <Input id="nomineeEmail" type="email" {...register('nomineeEmail')} />
                </Field>
              </div>
            </div>
          ) : (
            <StaffSearch onPick={pick} />
          )}
          {errors.nomineeStaffNo && <p className="mt-2 text-xs font-medium text-destructive">{errors.nomineeStaffNo.message}</p>}
        </Section>

        <Section title="Nominator" hint="You, from your HR record.">
          <div className="grid gap-4 sm:grid-cols-2">
            <ReadOnly label="Name" value={`${me.fullName} (${me.staffNo})`} />
            <ReadOnly label="Rank" value={me.rank} />
            <ReadOnly label="College / faculty / school / section / dept." value={me.unit} wide />
            <ReadOnly label="Date of nomination" value={date(existing?.createdAt ?? new Date().toISOString(), 'long')} />
            <ReadOnly label="E-mail" value={me.email} />
            <Field label="Nominator’s telephone no." htmlFor="nominatorPhone">
              <Input id="nominatorPhone" {...register('nominatorPhone')} />
            </Field>
          </div>
        </Section>

        <Section title="Area of award" hint="Choose the area you are nominating your colleague in, and follow its criteria.">
          {home.areas.length > 0 && (
            <div role="radiogroup" className="grid gap-2.5 sm:grid-cols-2">
              {home.areas.map((a) => {
                const on = !otherArea && Number(areaId) === Number(a.id)
                const ineligible = nominee?.staffGroup && a.eligible !== 'ALL' && a.eligible !== nominee.staffGroup.toUpperCase()
                return (
                  <label
                    key={a.id}
                    className={cn(
                      'flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40',
                      on ? 'border-primary bg-primary-soft/50' : 'hover:border-slate-300',
                      ineligible && 'opacity-50',
                    )}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      checked={on}
                      disabled={Boolean(ineligible)}
                      onChange={() => (setOtherArea(false), setValue('areaId', a.id, { shouldValidate: true }), setValue('areaOther', ''))}
                    />
                    <Award className={cn('mt-0.5 size-4 shrink-0', on ? 'text-primary' : 'text-amber-600')} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-800">{a.title}</span>
                      <span className="block text-xs text-muted-foreground">{ELIGIBLE_LABELS[a.eligible as keyof typeof ELIGIBLE_LABELS] ?? 'All staff'}</span>
                    </span>
                  </label>
                )
              })}
              <label className={cn('flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-3.5 text-sm', otherArea ? 'border-primary bg-primary-soft/50' : 'hover:border-slate-300')}>
                <input type="radio" className="sr-only" checked={otherArea} onChange={() => (setOtherArea(true), setValue('areaId', ''))} />
                <Plus className="size-4 text-slate-500" /> Another area (state it)
              </label>
            </div>
          )}
          {otherArea && (
            <Field label="Area of award" htmlFor="areaOther" required className="mt-4" error={errorAt(errors, 'areaOther')}>
              <Input id="areaOther" {...register('areaOther')} placeholder="e.g. Excellence in customer service" />
            </Field>
          )}
          {errors.areaId && <p className="mt-2 text-xs font-medium text-destructive">{errors.areaId.message}</p>}
          {area?.criteria && !otherArea && (
            <div className="mt-4 rounded-xl bg-secondary-light/50 px-4 py-3 text-sm text-slate-700">
              <p className="mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">Criteria for {area.title}</p>
              <p className="whitespace-pre-line">{area.criteria}</p>
            </div>
          )}
        </Section>

        <Section title="Why your nominee should be considered" hint="Kindly follow the criteria: give specific examples of what your nominee has done and the difference it made.">
          <Controller
            control={control}
            name="justification"
            render={({ field }) => <RichTextEditor value={field.value} onChange={field.onChange} minHeight={200} invalid={Boolean(errors.justification)} placeholder="Describe the achievement, contribution or conduct that merits recognition…" />}
          />
          {errors.justification && <p className="mt-2 text-xs font-medium text-destructive">{errors.justification.message}</p>}

          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-800">Supporting documents (optional)</p>
              <Button type="button" size="sm" variant="outline" disabled={attachments.fields.length >= 10} onClick={() => attachments.append({ title: '', file: '' })}>
                <Plus /> Add a document
              </Button>
            </div>
            {attachments.fields.map((f, i) => (
              <div key={f.id} className="grid gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Field label={`Document ${i + 1} title`} error={errorAt(errors, `attachments.${i}.title`)}>
                  <Input {...register(`attachments.${i}.title`)} placeholder="e.g. Letter of commendation" />
                </Field>
                <Button type="button" variant="ghost" size="sm" className="self-end" onClick={() => attachments.remove(i)} aria-label={`Remove document ${i + 1}`}>
                  <Trash2 />
                </Button>
                <div className="sm:col-span-2">
                  <Controller
                    control={control}
                    name={`attachments.${i}.file`}
                    render={({ field }) => <FileField accept=".pdf,application/pdf" endpoint="/portal/files" value={{ url: field.value || null, name: field.value ? 'Document PDF' : null }} onChange={(fl) => field.onChange(fl.url ?? '')} />}
                  />
                  {errorAt(errors, `attachments.${i}.file`) && <p className="mt-1 text-xs font-medium text-destructive">{errorAt(errors, `attachments.${i}.file`)}</p>}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Declaration">
          <Controller
            control={control}
            name="consent"
            render={({ field }) => (
              <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-4', field.value ? 'border-primary bg-primary-soft/50' : 'hover:border-slate-300')}>
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={Boolean(field.value)} onChange={(e) => field.onChange(e.target.checked)} />
                <span className="text-sm leading-relaxed text-slate-700">
                  I, <b>{me.fullName}</b>, confirm that this nomination is made in good faith and that, to the best of my knowledge, what I have stated about my nominee is true.
                </span>
              </label>
            )}
          />
          {errors.consent && <p className="mt-2 text-xs font-medium text-destructive">{errors.consent.message}</p>}
        </Section>

        {error && <p className="rounded-xl bg-secondary-light px-4 py-3 text-sm font-medium text-secondary-light-foreground">{error}</p>}
        <div className="sticky bottom-0 z-10 -mx-6 flex items-center justify-end gap-2 border-t bg-white/85 px-6 py-4 backdrop-blur max-md:-mx-4 max-md:px-4">
          <Button type="button" variant="outline" onClick={() => navigate({ to: '/portal/forms/nominations' })}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />} {existing ? 'Save changes' : 'Submit nomination'}
          </Button>
        </div>
      </form>
    </>
  )
}

/** Search the University's staff by name or staff number. */
function StaffSearch({ onPick }: { onPick: (p: Person) => void }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  const found = useQuery({ queryKey: ['portal', 'nominations', 'staff', term], queryFn: () => api.get<Array<Person>>('/portal/nominations/staff', { q: term }), enabled: term.length >= 2 })
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or staff number…" className="pl-10" aria-label="Search for the colleague" />
      </div>
      {term.length >= 2 && (
        <ul className="mt-2 max-h-72 divide-y overflow-y-auto rounded-xl border">
          {found.isLoading && <li className="px-4 py-3 text-sm text-muted-foreground">Searching…</li>}
          {found.data?.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">No current member of staff matches “{term}”.</li>}
          {found.data?.map((p) => (
            <li key={p.staffNo}>
              <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
                <UserRound className="size-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800">
                    {p.fullName} <span className="font-mono text-xs font-normal text-muted-foreground">({p.staffNo})</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{[p.rank, p.unit].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-white">
      <header className="border-b bg-gradient-to-r from-slate-50/90 to-white px-5 py-4">
        <h2 className="font-bold text-slate-900">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

function ReadOnly({ label, value, wide }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <p className="text-[0.8rem] font-semibold text-slate-700">{label}</p>
      <p className="mt-1.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800">{value || '—'}</p>
    </div>
  )
}

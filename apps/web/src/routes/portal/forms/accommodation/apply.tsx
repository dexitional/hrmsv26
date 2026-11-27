// Forms → Accommodation → Apply (or change an application still SUBMITTED,
// ?id=). The University's form for the staff member's category, section by
// section, with the points its rules give worked out as they fill it in.
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Calculator, Home, Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import {
  CATEGORY_INFO,
  DUTY_LABELS,
  DUTY_POSTS,
  POINT_HEADS,
  PRESENT_OPTIONS,
  STAY_COUNTS,
  accommodationApplySchema,
  computePoints,
  monthsBetween,
  statusTable,
} from '#/lib/accommodation'
import type { AccommodationCategory, PresentType } from '#/lib/accommodation'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect } from '#/components/ui/input'
import { Field, errorAt } from '#/components/admin/form'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { ACCOMMODATION_KEY } from '#/components/accommodation/application-view'
import type { AccommodationHomeData, Application } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/portal/forms/accommodation/apply')({
  validateSearch: z.object({ id: z.coerce.number().int().positive().optional() }),
  head: () => ({ meta: [{ title: 'Apply for accommodation · Staff portal · UCC HRMS' }] }),
  component: ApplyPage,
})

type In = z.input<typeof accommodationApplySchema>

function ApplyPage() {
  const { id } = Route.useSearch()
  const home = useQuery({ queryKey: ACCOMMODATION_KEY, queryFn: () => api.get<AccommodationHomeData>('/portal/accommodation') })
  const existing = useQuery({ queryKey: [...ACCOMMODATION_KEY, id], queryFn: () => api.get<Application>(`/portal/accommodation/${id}`), enabled: Boolean(id) })
  if (home.isLoading || (id && existing.isLoading) || !home.data) return <CardSkeleton />
  const { category } = home.data
  if (!category) return <EmptyState title="No accommodation form for your category" description="The University’s accommodation forms are for senior members and senior staff." />
  if (existing.data && existing.data.status !== 'SUBMITTED')
    return <EmptyState title="This application can no longer be changed" description="It is with the Directorate of Human Resource." />
  return <ApplicationForm category={category} home={home.data} existing={existing.data ?? null} />
}

function ApplicationForm({ category, home, existing }: { category: AccommodationCategory; home: AccommodationHomeData; existing: Application | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const info = CATEGORY_INFO[category]
  const p = home.particulars
  const s = home.suggested
  const sm = category === 'SM'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const blankPrefs = Array.from({ length: info.maxPreferences }, (_, i) => existing?.preferences[i] ?? '')
  const form = useForm<In>({
    resolver: zodResolver(accommodationApplySchema),
    defaultValues: existing
      ? {
          phone: existing.phone ?? p.phone,
          statusRank: existing.statusRank ?? '',
          presentType: existing.presentType,
          presentHouse: existing.presentHouse ?? '',
          occupiedSince: existing.occupiedSince ?? '',
          studyFrom: existing.studyFrom ?? '',
          studyTo: existing.studyTo ?? '',
          married: existing.married,
          spouseStaffNo: existing.spouseStaffNo ?? '',
          children: existing.children,
          dutyPost: existing.dutyPost ?? '',
          dutySince: existing.dutySince ?? '',
          preferences: blankPrefs,
          signedName: existing.signedName ?? p.fullName,
          agree: false as never,
        }
      : {
          phone: p.phone,
          statusRank: s.statusRank ?? '',
          presentType: 'NONE',
          presentHouse: '',
          occupiedSince: '',
          studyFrom: '',
          studyTo: '',
          married: Boolean(s.married),
          spouseStaffNo: '',
          children: Number(s.children ?? 0),
          dutyPost: s.dutyPost ?? '',
          dutySince: s.dutySince ?? '',
          preferences: blankPrefs,
          signedName: p.fullName,
          agree: false as never,
        },
  })
  const { register, control, handleSubmit, formState } = form
  const errors = formState.errors
  const v = useWatch({ control }) as In

  const today = new Date().toISOString().slice(0, 10)
  const points = useMemo(
    () =>
      computePoints({
        category,
        appointDate: p.appointDate,
        asOf: today,
        statusRank: v.statusRank ?? '',
        presentType: (v.presentType ?? 'NONE') as PresentType,
        occupiedSince: (v.occupiedSince as string) || null,
        studyFrom: sm ? (v.studyFrom as string) || null : null,
        studyTo: sm ? (v.studyTo as string) || null : null,
        married: Boolean(v.married),
        children: Number(v.children) || 0,
        dutyPost: sm ? (v.dutyPost ?? '') : '',
        dutySince: sm ? (v.dutySince as string) || null : null,
      }),
    [category, p.appointDate, today, sm, v],
  )

  // A married couple only: clear the joint applicant when "married" is unticked.
  useEffect(() => {
    if (!v.married && v.spouseStaffNo) form.setValue('spouseStaffNo', '')
  }, [v.married, v.spouseStaffNo, form])

  const submit = handleSubmit(async (data) => {
    setBusy(true)
    setError(null)
    try {
      const r = existing ? await api.put<{ id: number }>(`/portal/accommodation/${existing.id}`, data) : await api.post<{ id: number }>('/portal/accommodation', data)
      await queryClient.invalidateQueries({ queryKey: ACCOMMODATION_KEY })
      toast.success(existing ? 'Your application was updated.' : 'Your application was submitted to the Directorate of Human Resource.')
      await navigate({ to: '/portal/forms/accommodation/$id', params: { id: String(r.id) } })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  })

  // A list-wide error sits on the list, or on its root once fields are registered.
  const prefError = errorAt(errors, 'preferences') ?? errorAt(errors, 'preferences.root')
  const serviceMonths = monthsBetween(p.appointDate, today)
  const statuses = statusTable(category)

  return (
    <>
      <PageHeader
        back={{ to: '/portal/forms/accommodation', label: 'Accommodation' }}
        eyebrow={info.label}
        title={existing ? `Change application #${existing.id}` : 'Apply for accommodation'}
        description={info.form}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <form onSubmit={submit} className="min-w-0 space-y-6">
          <Section n="1" title="Particulars" hint="From your HR record. Contact HR through Helpdesk & Support if anything is wrong.">
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnly label="Name" value={p.fullName} />
              <ReadOnly label="Staff number" value={p.staffNo} />
              <ReadOnly label={sm ? 'Department' : 'Department / section'} value={p.unitName} />
              <ReadOnly label={sm ? 'Rank' : 'Current designation'} value={p.designation} />
              <ReadOnly label={sm ? 'Date of taking up University appointment' : 'Date of appointment'} value={date(p.appointDate, 'long')} />
              <Field label="Mobile number" htmlFor="phone" required error={errors.phone?.message}>
                <Input id="phone" {...register('phone')} />
              </Field>
            </div>
          </Section>

          <Section n={sm ? 'A' : '7'} title="Status points" hint={sm ? 'Choose your rank from the status point table on the form.' : 'Choose the band of grades yours falls in.'}>
            <Field label={sm ? 'Rank' : 'Grade band'} htmlFor="statusRank" hint={s.statusRank ? `Suggested from your designation: ${s.statusRank}. HR confirms it.` : 'HR confirms it. Leave it blank if your rank is not listed.'}>
              <NativeSelect id="statusRank" {...register('statusRank')}>
                <option value="">Not listed / let HR assess</option>
                {statuses.map((r) => (
                  <option key={r.rank} value={r.rank}>
                    {r.rank} — {r.points} points
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </Section>

          <Section
            n={sm ? 'B' : '8'}
            title="Service points"
            hint={sm ? '1 point for every month of service to the University; an approved study leave period with pay earns 1 point every three months.' : '2 points for each year of service to the University.'}
          >
            <p className="mb-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
              {serviceMonths} months of service since {date(p.appointDate, 'long')}.
            </p>
            {sm && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Study leave from" htmlFor="studyFrom" hint="If you have proceeded on approved study leave with pay.">
                  <Input id="studyFrom" type="date" {...register('studyFrom')} />
                </Field>
                <Field label="Study leave to" htmlFor="studyTo" error={errorAt(errors, 'studyTo')}>
                  <Input id="studyTo" type="date" {...register('studyTo')} />
                </Field>
              </div>
            )}
          </Section>

          <Section n={sm ? 'C' : '10'} title="Present accommodation">
            <Controller
              control={control}
              name="presentType"
              render={({ field }) => (
                <div role="radiogroup" className="grid gap-2.5 sm:grid-cols-2">
                  {PRESENT_OPTIONS[category].map((o) => {
                    const on = field.value === o.value
                    return (
                      <label
                        key={o.value}
                        className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${on ? 'border-primary bg-primary-soft/50' : 'hover:border-slate-300'}`}
                      >
                        <input type="radio" className="sr-only" checked={on} onChange={() => field.onChange(o.value)} />
                        <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-primary' : 'border-slate-300'}`}>
                          {on && <span className="size-1.5 rounded-full bg-primary" />}
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">{o.label}</span>
                          <span className="block text-xs text-muted-foreground">{o.rule}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            />
            {v.presentType !== 'NONE' && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Present University bungalow/flat no." htmlFor="presentHouse" required={v.presentType !== 'JUNIOR_STAFF'} error={errors.presentHouse?.message}>
                  <Input id="presentHouse" {...register('presentHouse')} placeholder="e.g. Bungalow 12, Science Village" />
                </Field>
                {STAY_COUNTS.includes(v.presentType ?? '') && (
                  <Field label="Date of occupation" htmlFor="occupiedSince" required error={errors.occupiedSince?.message as string | undefined}>
                    <Input id="occupiedSince" type="date" {...register('occupiedSince')} />
                  </Field>
                )}
              </div>
            )}
          </Section>

          <Section n={sm ? 'D' : '9'} title="Family points" hint={sm ? 'A married couple receives two points for marriage and one point for each child, up to five.' : 'Two points for marriage, and one point for each child or registered ward, up to five.'}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex items-center gap-2.5 self-end rounded-xl border px-3.5 py-2.5 text-sm font-medium text-slate-800">
                <input type="checkbox" className="size-4 accent-primary" {...register('married')} />
                I am married
              </label>
              <Field label={sm ? 'Number of children' : 'Number of children or registered wards'} htmlFor="children" hint={`${Number(s.children ?? 0)} on your HR record.`} error={errors.children?.message}>
                <Input id="children" type="number" min={0} max={30} {...register('children')} />
              </Field>
              {v.married && (
                <Field
                  label="Applying jointly with your spouse? Their staff number"
                  htmlFor="spouseStaffNo"
                  className="sm:col-span-2"
                  hint="A married couple within the same staff category may apply together on one form. Leave blank to apply alone."
                  error={errors.spouseStaffNo?.message as string | undefined}
                >
                  <Input id="spouseStaffNo" inputMode="numeric" {...register('spouseStaffNo')} placeholder="e.g. 12345" />
                </Field>
              )}
            </div>
          </Section>

          {sm && (
            <Section n="E" title="Duty points" hint="Applicants performing special duties (Provosts/Deans/Heads of Departments) receive 3 points if they have been at post for more than one year.">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Special duty" htmlFor="dutyPost">
                  <NativeSelect id="dutyPost" {...register('dutyPost')}>
                    <option value="">None</option>
                    {DUTY_POSTS.map((d) => (
                      <option key={d} value={d}>
                        {DUTY_LABELS[d]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                {v.dutyPost && (
                  <Field label="At post since" htmlFor="dutySince" required error={errors.dutySince?.message as string | undefined}>
                    <Input id="dutySince" type="date" {...register('dutySince')} />
                  </Field>
                )}
              </div>
            </Section>
          )}

          <Section
            n={sm ? 'F' : '11'}
            title="Bungalow/flat applied for, in order of preference"
            hint="You are taken to be willing to occupy, in order of preference, any bungalow/flat you list, and NOT willing to occupy any you do not list."
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {Array.from({ length: info.maxPreferences }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-mono text-xs font-bold text-primary">{info.marks[i]}</span>
                  <Input {...register(`preferences.${i}`)} placeholder={i === 0 ? 'e.g. Bungalow 34' : ''} aria-label={`Preference ${info.marks[i]}`} />
                </div>
              ))}
            </div>
            {prefError && <p className="mt-2 text-xs font-medium text-destructive">{prefError}</p>}
          </Section>

          <Section n="✓" title="Declaration and signature">
            <label className="mb-4 flex items-start gap-2.5 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" {...register('agree')} />
              <span>I confirm the information on this form is true, and I understand that HR will check the points I have claimed.</span>
            </label>
            {errors.agree && <p className="-mt-2 mb-3 text-xs font-medium text-destructive">{errors.agree.message}</p>}
            <Field label="Signature (type your full name)" htmlFor="signedName" required error={errors.signedName?.message}>
              <Input id="signedName" {...register('signedName')} className="font-semibold italic" />
            </Field>
          </Section>

          {error && <p className="rounded-xl bg-secondary-light px-4 py-3 text-sm font-medium text-secondary-light-foreground">{error}</p>}

          <div className="sticky bottom-0 z-10 -mx-6 flex items-center justify-end gap-2 border-t bg-white/85 px-6 py-4 backdrop-blur max-md:-mx-4 max-md:px-4">
            <p className="mr-auto font-mono text-sm font-bold text-slate-800 lg:hidden">{points.total} points</p>
            <Button type="button" variant="outline" onClick={() => navigate({ to: '/portal/forms/accommodation' })}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Send />} {existing ? 'Save changes' : 'Submit application'}
            </Button>
          </div>
        </form>

        <aside className="max-lg:hidden lg:sticky lg:top-6 lg:self-start">
          <div className="overflow-hidden rounded-2xl border bg-white shadow-xs">
            <div className="flex items-center gap-3 border-b bg-gradient-to-br from-primary-soft/70 to-white px-5 py-4">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
                <Calculator className="size-5" />
              </span>
              <div>
                <p className="text-xs text-muted-foreground">Points claimed</p>
                <p className="font-mono text-2xl leading-none font-bold text-slate-900">{points.total}</p>
              </div>
            </div>
            <ul className="divide-y px-5">
              {POINT_HEADS[category].map((h) => (
                <li key={h.key} className="py-3">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-700">{h.label.replace(/^[A-Z0-9]+\.\s*/, '')}</span>
                    <span className="font-mono font-bold">{points[h.key]}</span>
                  </div>
                  <p className="mt-0.5 text-[0.72rem] leading-snug text-muted-foreground">{points.notes[h.key]}</p>
                </li>
              ))}
            </ul>
            <p className="flex gap-2 border-t bg-slate-50/70 px-5 py-3 text-[0.72rem] text-muted-foreground">
              <Home className="mt-px size-3.5 shrink-0" /> Worked out from the form’s rules as at today. HR checks every head before deciding.
            </p>
          </div>
        </aside>
      </div>
    </>
  )
}

function Section({ n, title, hint, children }: { n: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-white">
      <header className="flex items-start gap-3.5 border-b bg-gradient-to-r from-slate-50/90 to-white px-5 py-4">
        <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-white px-1.5 font-mono text-xs font-bold text-slate-600 ring-1 ring-border">{n}</span>
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

function ReadOnly({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[0.8rem] font-semibold text-slate-700">{label}</p>
      <p className="mt-1.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800">{value || '—'}</p>
    </div>
  )
}

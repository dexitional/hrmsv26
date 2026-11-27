// CV Writer (staff portal → Tools & Support). The staff member writes
// their CV section by section in the approved standard format for their
// category, with the format's guidelines beside each section, then prints it
// (or saves it as PDF). The first draft comes from their HR record.
import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { Control, UseFormRegister } from 'react-hook-form'
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, Check, CheckCircle2, ChevronDown, CloudUpload, Inbox, FileUser, Lightbulb, Loader2, Plus, Printer, RotateCcw, Save, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { api, errorMessage } from '#/lib/api-client'
import {
  CV_FORMATS,
  CV_FORMAT_INFO,
  CV_ORDER,
  CV_SECTIONS,
  CV_TEMPLATES,
  CV_TEMPLATE_INFO,
  PAPER_PARTS,
  PROMOTION_NOTE,
  PUBLICATION_PARTS,
  WEB_PARTS,
  ageOn,
  cvSaveSchema,
  sectionFilled,
  sectionGuide,
  sectionNav,
  sectionQualifier,
  sectionTitle,
} from '#/lib/cv'
import type { CvData, CvFormat, CvSectionKey, CvTemplate } from '#/lib/cv'
import { Button } from '#/components/ui/button'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { RichTextEditor } from '#/components/ui/rich-text-editor'
import { useConfirm } from '#/components/admin/confirm'
import { Field } from '#/components/admin/form'
import { PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'

export const Route = createFileRoute('/portal/cv')({
  head: () => ({ meta: [{ title: 'CV Writer · Staff portal · UCC HRMS' }] }),
  component: CvWriterPage,
})

type CvResponse = {
  staff: { staffNo: number; fullName: string }
  suggested: CvFormat
  saved: { format: CvFormat; data: CvData; savedAt: string } | null
  hr: CvData
}
type Values = { format: CvFormat; data: CvData }

export const CV_QUERY_KEY = ['portal', 'cv']

function CvWriterPage() {
  const { data, isLoading } = useQuery({ queryKey: CV_QUERY_KEY, queryFn: () => api.get<CvResponse>('/portal/cv'), refetchOnWindowFocus: false })
  if (isLoading || !data) return <CardSkeleton />
  return <CvWriter key={data.saved?.savedAt ?? 'new'} source={data} />
}

// ---------------------------------------------------------------- Editor

type SaveState = { kind: 'idle' } | { kind: 'pending' } | { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'failed'; why: string }

function CvWriter({ source }: { source: CvResponse }) {
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const form = useForm<Values>({ defaultValues: { format: source.saved?.format ?? source.suggested, data: source.saved?.data ?? source.hr } })
  const { control, register, watch, getValues, setValue, reset } = form
  const format = watch('format')
  const template = watch('data.template') ?? 'official'
  const values = watch('data')
  const order = CV_ORDER[format]

  // ------------------------------------------------ Saving (autosave a few seconds after the last change)
  const [state, setState] = useState<SaveState>(source.saved ? { kind: 'saved', at: new Date(source.saved.savedAt) } : { kind: 'idle' })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)
  const save = useRef(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current)
    const parsed = cvSaveSchema.safeParse(getValues())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      setState({ kind: 'failed', why: issue?.message ?? 'Check the CV' })
      return false
    }
    dirty.current = false
    setState({ kind: 'saving' })
    try {
      await api.put('/portal/cv', parsed.data)
      setState({ kind: 'saved', at: new Date() })
      return true
    } catch (err) {
      dirty.current = true
      setState({ kind: 'failed', why: errorMessage(err) })
      return false
    }
  }).current

  useEffect(() => {
    const sub = watch(() => {
      dirty.current = true
      setState((s) => (s.kind === 'pending' ? s : { kind: 'pending' }))
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void save(), 4000)
    })
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      sub.unsubscribe()
      window.removeEventListener('beforeunload', warn)
      if (timer.current) clearTimeout(timer.current)
      if (dirty.current) void save()
    }
  }, [watch, save])

  const print = async () => {
    // Opened at once (so the browser allows the new tab), then pointed at the printout once saved.
    const tab = window.open('', '_blank')
    if (await save()) {
      if (tab) tab.location.href = '/print/cv'
      else window.location.href = '/print/cv'
    } else {
      tab?.close()
      toast.error('Save the CV before printing it.')
    }
  }

  const startAgain = () =>
    confirm({
      title: 'Start again from your HR record?',
      description: 'Everything you have written in the CV Writer is discarded and a new draft is made from your HR record.',
      confirmLabel: 'Start again',
      danger: true,
      onConfirm: async () => {
        await api.delete('/portal/cv')
        dirty.current = false
        reset({ format: source.suggested, data: source.hr })
        await queryClient.invalidateQueries({ queryKey: CV_QUERY_KEY })
        toast.success('A new draft was made from your HR record.')
      },
    })

  const refillPersonal = () =>
    confirm({
      title: 'Refill your personal information?',
      description: 'Section 1 is replaced with the particulars on your HR record. Your web presence links are kept.',
      confirmLabel: 'Refill',
      onConfirm: () => setValue('data.personal', { ...source.hr.personal, web: getValues('data.personal.web') }, { shouldDirty: true }),
    })

  const info = CV_FORMAT_INFO[format]
  const [active, setActive] = useActiveSection(order)

  return (
    <>
      {dialog}
      <PageHeader
        eyebrow="Tools & Support"
        title="CV Writer"
        description="Write your CV in the University’s approved standard format for your category. Each section carries the format’s guidelines; your work is saved as you type, and you can print it or save it as a PDF."
        actions={
          <>
            <Button variant="outline" onClick={() => void save()} disabled={state.kind === 'saving'}>
              <Save /> Save
            </Button>
            <Button onClick={() => void print()}>
              <Printer /> Preview &amp; print
            </Button>
          </>
        }
      />

      <section aria-labelledby="cv-format-label" className="mb-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p id="cv-format-label" className="eyebrow">Approved CV format</p>
            <p className="mt-1 text-sm text-muted-foreground">{info.approval}</p>
          </div>
        </div>
        <div role="radiogroup" aria-labelledby="cv-format-label" className="grid gap-3 sm:grid-cols-3">
          {CV_FORMATS.map((f) => {
            const on = f === format
            return (
              <label
                key={f}
                className={`group relative flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${
                  on ? 'border-primary bg-primary-soft/50 shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_12%,transparent)]' : 'border-border bg-white hover:border-slate-300 hover:shadow-xs'
                }`}
              >
                <input type="radio" value={f} {...register('format')} className="sr-only" />
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500 group-hover:text-slate-700'}`}>
                  <FileUser className="size-[1.1rem]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-900">{CV_FORMAT_INFO[f].label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{CV_ORDER[f].length} sections</span>
                  {f === source.suggested && <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700 ring-1 ring-emerald-600/15">Your category</span>}
                </span>
                <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-primary' : 'border-slate-300'}`}>
                  {on && <span className="size-1.5 rounded-full bg-primary" />}
                </span>
              </label>
            )
          })}
        </div>
        {format !== source.suggested && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 ring-1 ring-amber-600/15">
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            Your HR record puts you in the {CV_FORMAT_INFO[source.suggested].label} category. Use that format unless you are applying for a post in another category.
          </p>
        )}
      </section>

      <section aria-labelledby="cv-design-label" className="mb-8">
        <div className="mb-3">
          <p id="cv-design-label" className="eyebrow">Printout design</p>
          <p className="mt-1 text-sm text-muted-foreground">Five professional designs. Each keeps the approved sections, order and numbering; only the presentation changes. You can switch on the printout too.</p>
        </div>
        <div role="radiogroup" aria-labelledby="cv-design-label" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {CV_TEMPLATES.map((t) => {
            const on = t === template
            return (
              <label
                key={t}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${
                  on ? 'border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_12%,transparent)]' : 'border-border hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm'
                }`}
              >
                <input type="radio" value={t} {...register('data.template')} className="sr-only" />
                <div className={`border-b px-4 pt-4 ${on ? 'bg-primary-soft/50' : 'bg-slate-50'}`}>
                  <TemplateThumb id={t} />
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{CV_TEMPLATE_INFO[t].name}</span>
                    <span className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-primary' : 'border-slate-300'}`}>
                      {on && <span className="size-1.5 rounded-full bg-primary" />}
                    </span>
                  </span>
                  <span className="text-[0.72rem] leading-snug text-muted-foreground">{CV_TEMPLATE_INFO[t].description}</span>
                </div>
              </label>
            )
          })}
        </div>
      </section>

      <SectionChips order={order} values={values} active={active} onPick={setActive} />

      <div className="grid gap-8 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <SectionNavigator order={order} format={format} values={values} state={state} onStartAgain={startAgain} active={active} onPick={setActive} />

        <form onSubmit={(e) => (e.preventDefault(), void save())} className="min-w-0 space-y-7">
          {order.map((k, i) => (
            <SectionCard key={k} sectionKey={k} index={i + 1} format={format} done={sectionFilled(k, values)} active={k === active}>
              <SectionBody k={k} format={format} control={control} register={register} values={values} onRefillPersonal={refillPersonal} />
            </SectionCard>
          ))}
          <p className="text-xs text-muted-foreground italic">{PROMOTION_NOTE}</p>
          <div className="sticky bottom-0 z-10 -mx-6 flex items-center justify-end gap-2 border-t bg-white/85 px-6 py-4 backdrop-blur max-md:-mx-4 max-md:px-4">
            <div className="mr-auto max-sm:hidden lg:hidden">
              <SaveStatus state={state} compact />
            </div>
            <Button type="submit" variant="outline" disabled={state.kind === 'saving'}>
              <Save /> Save
            </Button>
            <Button type="button" onClick={() => void print()}>
              <Printer /> Preview &amp; print
            </Button>
          </div>
        </form>
      </div>
    </>
  )
}

function SaveStatus({ state, compact }: { state: SaveState; compact?: boolean }) {
  const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const [icon, text, tone] =
    state.kind === 'saving'
      ? [<Loader2 key="i" className="size-3.5 animate-spin" />, 'Saving…', 'bg-slate-100 text-slate-600']
      : state.kind === 'saved'
        ? [<CheckCircle2 key="i" className="size-3.5" />, `Saved at ${time(state.at)}`, 'bg-emerald-50 text-emerald-700']
        : state.kind === 'pending'
          ? [<CloudUpload key="i" className="size-3.5" />, 'Saving shortly…', 'bg-slate-100 text-slate-600']
          : state.kind === 'failed'
            ? [<AlertTriangle key="i" className="size-3.5" />, `Not saved: ${state.why}`, 'bg-amber-50 text-amber-800']
            : [<CloudUpload key="i" className="size-3.5" />, compact ? 'Not saved yet' : 'Not saved yet · drafted from your HR record', 'bg-slate-100 text-slate-600']
  return (
    <p className={`inline-flex max-w-full items-start gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${tone}`} role="status" aria-live="polite">
      <span className="mt-px shrink-0">{icon}</span>
      <span className="min-w-0">{text}</span>
    </p>
  )
}

// ---------------------------------------------------------------- Section navigator

/** The section being read: the last one whose top has passed the upper part of the screen. */
function useActiveSection(order: Array<CvSectionKey>) {
  const [active, setActive] = useState<CvSectionKey>(order[0]!)
  const key = order.join()
  useEffect(() => {
    const els = order.map((k) => document.getElementById(`cv-${k}`)).filter((e): e is HTMLElement => Boolean(e))
    const seen = new Map<string, boolean>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        const first = els.find((el) => seen.get(el.id))
        if (first) setActive(first.id.slice(3) as CvSectionKey)
      },
      { rootMargin: '-15% 0px -65% 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [active, setActive] as const
}

const goTo = (k: CvSectionKey) => {
  document.getElementById(`cv-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  // Focus the first field, without a second jump.
  window.setTimeout(() => (document.querySelector<HTMLElement>(`#cv-${k} input, #cv-${k} textarea, #cv-${k} select, #cv-${k} [contenteditable]`))?.focus({ preventScroll: true }), 450)
}

function ProgressRing({ value, size = 52 }: { value: number; size?: number }) {
  const stroke = 5
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-100" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        className={`transition-[stroke-dashoffset] duration-500 ${value >= 1 ? 'stroke-emerald-500' : 'stroke-primary'}`}
      />
    </svg>
  )
}

function SectionNavigator({
  order,
  format,
  values,
  state,
  onStartAgain,
  active,
  onPick: setActive,
}: {
  order: Array<CvSectionKey>
  format: CvFormat
  values: CvData
  state: SaveState
  onStartAgain: () => void
  active: CvSectionKey
  onPick: (k: CvSectionKey) => void
}) {
  const done = order.map((k) => sectionFilled(k, values))
  const count = done.filter(Boolean).length
  const pct = count / order.length
  // Hobbies are optional, so they never count as missing.
  const nextEmpty = order.find((k, i) => !done[i] && !CV_SECTIONS[k].optional)
  return (
    <aside className="max-lg:hidden lg:sticky lg:top-6 lg:self-start">
      <div className="overflow-hidden rounded-2xl border bg-white shadow-xs">
        <div className="flex items-center gap-3.5 border-b bg-gradient-to-br from-primary-soft/70 to-white px-5 py-5">
          <div className="relative">
            <ProgressRing value={pct} size={58} />
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[0.7rem] font-bold text-slate-800">{Math.round(pct * 100)}%</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">{count === order.length ? 'Every section done' : 'Your progress'}</p>
            <p className="text-xs text-muted-foreground">
              {count} of {order.length} sections filled
            </p>
          </div>
        </div>

        <nav aria-label="CV sections" className="no-scrollbar max-h-[calc(100dvh-21rem)] overflow-y-auto px-2.5 py-4">
          <ol className="relative space-y-1.5">
            {order.map((k, i) => {
              const isActive = k === active
              const isDone = done[i]
              const last = i === order.length - 1
              return (
                <li key={k} className="relative">
                  {/* The line joining the steps. */}
                  {!last && <span aria-hidden className={`absolute top-[2.45rem] bottom-[-0.95rem] left-[1.3rem] w-px ${isDone && done[i + 1] ? 'bg-emerald-200' : 'bg-slate-200'}`} />}
                  <button
                    type="button"
                    onClick={() => (setActive(k), goTo(k))}
                    title={sectionTitle(k, format)}
                    aria-current={isActive ? 'step' : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[0.82rem] transition-colors ${
                      isActive ? 'bg-primary-soft/70 font-semibold text-primary' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`relative z-[1] flex size-[1.6rem] shrink-0 items-center justify-center rounded-full font-mono text-[0.68rem] font-bold transition-all ${
                        isDone
                          ? 'bg-emerald-500 text-white'
                          : isActive
                            ? 'bg-primary text-white ring-4 ring-primary/15'
                            : 'border border-slate-300 bg-white text-slate-500 group-hover:border-slate-400'
                      }`}
                    >
                      {isDone ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{sectionNav(k)}</span>
                    {CV_SECTIONS[k].optional && !isDone && <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[0.6rem] font-medium text-slate-500">Optional</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <div className="space-y-3.5 border-t bg-slate-50/60 px-5 py-4">
          <SaveStatus state={state} />
          {nextEmpty && (
            <button
              type="button"
              onClick={() => (setActive(nextEmpty), goTo(nextEmpty))}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-primary/30 bg-white px-3 py-2.5 text-left text-xs font-semibold text-primary hover:border-primary/60 hover:bg-primary-soft/40"
            >
              <span className="min-w-0 truncate">Next: {sectionNav(nextEmpty)}</span>
              <ArrowRight className="size-3.5 shrink-0" />
            </button>
          )}
          <button type="button" onClick={onStartAgain} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive">
            <RotateCcw className="size-3.5" /> Start again from HR record
          </button>
        </div>
      </div>
    </aside>
  )
}

/** Below the large-screen layout: a sticky strip of section chips with a progress bar. */
function SectionChips({ order, values, active, onPick: setActive }: { order: Array<CvSectionKey>; values: CvData; active: CvSectionKey; onPick: (k: CvSectionKey) => void }) {
  const strip = useRef<HTMLDivElement>(null)
  const done = order.map((k) => sectionFilled(k, values))
  const count = done.filter(Boolean).length
  // Keep the current chip in view.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(`[data-k="${active}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [active])
  return (
    <div className="sticky top-0 z-20 -mx-6 mb-6 border-b max-lg:top-[61px] bg-white/90 px-6 pt-3.5 pb-3 backdrop-blur max-md:-mx-4 max-md:px-4 lg:hidden">
      <div className="mb-3 flex items-center gap-2.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(count / order.length) * 100}%` }} />
        </div>
        <span className="font-mono text-[0.7rem] font-semibold text-slate-600">
          {count}/{order.length}
        </span>
      </div>
      <div ref={strip} className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {order.map((k, i) => (
          <button
            key={k}
            data-k={k}
            type="button"
            onClick={() => (setActive(k), goTo(k))}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap transition-colors ${
              k === active ? 'border-primary bg-primary text-white' : done[i] ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {done[i] && k !== active ? <Check className="size-3" strokeWidth={3} /> : <span className="font-mono text-[0.65rem]">{i + 1}</span>}
            {sectionNav(k)}
          </button>
        ))}
      </div>
    </div>
  )
}

function SectionCard({
  sectionKey,
  index,
  format,
  done,
  active,
  children,
}: {
  sectionKey: CvSectionKey
  index: number
  format: CvFormat
  done: boolean
  active: boolean
  children: React.ReactNode
}) {
  const def = CV_SECTIONS[sectionKey]
  const qualifier = sectionQualifier(sectionKey, format)
  // Guidelines start open for sections still to write, folded for finished ones.
  const [tips, setTips] = useState(!done)
  return (
    <section
      id={`cv-${sectionKey}`}
      aria-labelledby={`cv-${sectionKey}-title`}
      className={`scroll-mt-44 overflow-hidden rounded-2xl border bg-white transition-shadow duration-300 lg:scroll-mt-6 ${
        active ? 'border-primary/25 shadow-[0_10px_30px_-12px_rgb(15_23_42/0.18),0_0_0_3px_color-mix(in_oklab,var(--primary)_7%,transparent)]' : 'shadow-xs'
      }`}
    >
      <header className="flex items-start gap-4 border-b bg-gradient-to-r from-slate-50/90 via-white to-white px-6 py-5 max-md:px-4">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold transition-colors ${
            done ? 'bg-emerald-500 text-white' : active ? 'bg-primary text-white' : 'bg-white text-slate-600 ring-1 ring-border'
          }`}
        >
          {done ? <Check className="size-4" strokeWidth={3} /> : String(index).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`cv-${sectionKey}-title`} className="text-[1.05rem] leading-snug font-bold text-slate-900">
            {sectionTitle(sectionKey, format)}
          </h2>
          {qualifier && <p className="mt-0.5 text-xs text-muted-foreground italic">{qualifier}</p>}
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold ${
            done ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15' : def.optional ? 'bg-slate-100 text-slate-500' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/15'
          }`}
        >
          {done ? 'Complete' : def.optional ? 'Optional' : 'To do'}
        </span>
      </header>

      <div className="space-y-6 px-6 py-6 max-md:px-4">
        <div className="rounded-xl border border-secondary-strong/25 bg-secondary-light/40">
          <button
            type="button"
            onClick={() => setTips((t) => !t)}
            aria-expanded={tips}
            className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[0.8rem] font-semibold text-slate-800"
          >
            <span className="flex size-6 items-center justify-center rounded-lg bg-white text-secondary-light-foreground shadow-xs">
              <Lightbulb className="size-3.5" />
            </span>
            <span className="flex-1">Guidelines</span>
            <ChevronDown className={`size-4 text-slate-500 transition-transform ${tips ? 'rotate-180' : ''}`} />
          </button>
          {tips && (
            <div className="border-t border-secondary-strong/15 px-4 pt-3 pb-4 text-[0.8rem] leading-relaxed text-slate-700">
              <p>{sectionGuide(sectionKey, format)}</p>
              {def.tips?.length ? (
                <ul className="mt-2 space-y-1.5">
                  {def.tips.map((t) => (
                    <li key={t} className="flex gap-2">
                      <span className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-secondary-strong" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </div>
        {children}
      </div>
    </section>
  )
}

/** A sub-section of the approved format (a, b, … or i, ii, …), in its own panel. */
function SubSection({ mark, title, hint, action, children }: { mark?: string; title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
        {mark && <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 px-1.5 font-mono text-[0.7rem] font-bold text-primary">{mark}</span>}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">{title}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </div>
  )
}

// ---------------------------------------------------------------- Section bodies

type FormProps = { control: Control<Values>; register: UseFormRegister<Values> }

function SectionBody({ k, format, control, register, values, onRefillPersonal }: FormProps & { k: CvSectionKey; format: CvFormat; values: CvData; onRefillPersonal: () => void }) {
  switch (k) {
    case 'personal':
      return <PersonalFields register={register} values={values} onRefill={onRefillPersonal} />
    case 'background':
      return (
        <Rows
          control={control}
          register={register}
          name="data.background"
          add="Add a programme"
          blank={{ institution: '', programme: '', period: '', ongoing: false }}
          columns={[
            { key: 'institution', label: 'Institution(s) attended', placeholder: 'e.g. UCC', span: 2 },
            { key: 'programme', label: 'Programme(s)', placeholder: 'e.g. M.Ed/MPhil (Adm. in Higher Edu)', span: 2 },
            { key: 'period', label: 'Period of education', placeholder: 'e.g. 2010–2014' },
            { key: 'ongoing', label: 'Ongoing', check: true },
          ]}
        />
      )
    case 'qualifications':
      return (
        <Rows
          control={control}
          register={register}
          name="data.qualifications"
          add="Add a qualification"
          blank={{ institution: '', qualification: '', awarded: '', ongoing: false }}
          columns={[
            { key: 'institution', label: 'Institution(s) attended', placeholder: 'e.g. UCC', span: 2 },
            { key: 'qualification', label: 'Qualification(s)', placeholder: 'e.g. M.Ed/MPhil (Adm. in Higher Edu)', span: 2 },
            { key: 'awarded', label: 'Date awarded', placeholder: 'e.g. 2014' },
            ...(format === 'NON_TEACHING' ? [{ key: 'ongoing', label: 'Ongoing', check: true }] : []),
          ]}
        />
      )
    case 'employment':
      return (
        <Rows
          control={control}
          register={register}
          name="data.employment"
          add="Add a post"
          note="Most recent first. Use the arrows to reorder."
          blank={{ period: '', employer: '', rank: '', position: '', duties: '' }}
          columns={[
            { key: 'period', label: 'Date(s)', placeholder: 'e.g. 2019–date' },
            { key: 'employer', label: 'Place of work', placeholder: 'e.g. University of Cape Coast, Directorate of HR', span: 3 },
            { key: 'rank', label: 'Rank', placeholder: 'e.g. Senior Administrative Assistant', span: 2 },
            { key: 'position', label: 'Position(s) held, if any', placeholder: 'e.g. Faculty Officer', span: 2 },
            ...(format === 'NON_TEACHING' ? [{ key: 'duties', label: 'Duties', placeholder: 'Main duties in this post…', span: 4 as const, area: true }] : []),
          ]}
        />
      )
    case 'leadership':
      return (
        <Rows
          control={control}
          register={register}
          name="data.leadership"
          add="Add a position"
          blank={{ position: '', unit: '', period: '' }}
          columns={[
            { key: 'position', label: 'Position', placeholder: 'e.g. Head of Department', span: 2 },
            { key: 'unit', label: 'Unit', placeholder: 'e.g. Department of Mathematics', span: 2 },
            { key: 'period', label: 'Dates', placeholder: 'e.g. 2021–2023' },
          ]}
        />
      )
    case 'research':
      return <Textarea {...register('data.research')} rows={3} placeholder="e.g. Higher education governance; staff development; records management" />
    case 'achievements':
      return (
        <Rows
          control={control}
          register={register}
          name="data.achievements"
          add="Add an achievement, award or grant"
          blank={{ title: '', details: '', date: '' }}
          columns={[
            { key: 'title', label: 'Achievement / award / grant', placeholder: 'e.g. Best Senior Staff Award', span: 2 },
            { key: 'details', label: 'Details', placeholder: 'Awarding body, amount, your role…', span: 2 },
            { key: 'date', label: 'Date', placeholder: 'e.g. 2022' },
          ]}
        />
      )
    case 'workshops':
      return (
        <Rows
          control={control}
          register={register}
          name="data.workshops"
          add="Add a workshop or conference"
          blank={{ title: '', place: '', dates: '', role: '' }}
          columns={[
            { key: 'title', label: 'Title', placeholder: 'e.g. Workshop on Records Management', span: 2 },
            { key: 'place', label: 'Place', placeholder: 'e.g. UCC, Cape Coast' },
            { key: 'dates', label: 'Dates', placeholder: 'e.g. 12–14 May 2024' },
            { key: 'role', label: 'Role played', placeholder: 'e.g. Participant' },
          ]}
        />
      )
    case 'teaching':
    case 'supervision':
    case 'mentoring':
      return (
        <Controller
          control={control}
          name={`data.${k}`}
          render={({ field }) => <RichTextEditor value={field.value} onChange={field.onChange} placeholder="Type here, or paste from Word…" />}
        />
      )
    case 'publications':
      return <RichParts control={control} base="data.publications" parts={PUBLICATION_PARTS} numbering="roman" />
    case 'papers':
      return <RichParts control={control} base="data.papers" parts={PAPER_PARTS} numbering="alpha" suffix=", if any" />
    case 'committees':
      return (
        <Rows
          control={control}
          register={register}
          name="data.committees"
          add="Add a committee or board"
          blank={{ name: '', role: '', dates: '' }}
          columns={[
            { key: 'name', label: 'Committee / board', placeholder: 'e.g. Welfare Committee', span: 2 },
            { key: 'role', label: 'Role played', placeholder: 'e.g. Secretary' },
            { key: 'dates', label: 'Dates', placeholder: 'e.g. 2020–2022' },
          ]}
        />
      )
    case 'community':
      return (
        <Rows
          control={control}
          register={register}
          name="data.community"
          add="Add a community service"
          blank={{ name: '', place: '', dates: '' }}
          columns={[
            { key: 'name', label: 'Service', placeholder: 'e.g. Patron, Youth Development Club', span: 2 },
            { key: 'place', label: 'Place', placeholder: 'e.g. Abura, Cape Coast' },
            { key: 'dates', label: 'Dates', placeholder: 'e.g. 2018–date' },
          ]}
        />
      )
    case 'memberships':
      return (
        <div className="space-y-4">
          {(
            [
              ['professional', 'a. Professional body', 'Add a professional body', 'e.g. Institute of Chartered Accountants, Ghana'],
              ['associations', 'b. Association', 'Add an association', 'e.g. Senior Staff Association, Ghana'],
            ] as const
          ).map(([key, label, add, placeholder]) => (
            <SubSection key={key} mark={label.slice(0, 1)} title={label.slice(3)} hint="Name of the body and the date you joined.">
              <Rows
                control={control}
                register={register}
                name={`data.memberships.${key}`}
                add={add}
                blank={{ name: '', joined: '' }}
                columns={[
                  { key: 'name', label: 'Name of the body', placeholder, span: 3 },
                  { key: 'joined', label: 'Date joined', placeholder: 'e.g. 2015' },
                ]}
              />
            </SubSection>
          ))}
        </div>
      )
    case 'hobbies':
      return <Textarea {...register('data.hobbies')} rows={2} placeholder="e.g. Reading, gardening, football" />
    case 'referees':
      return (
        <Rows
          control={control}
          register={register}
          name="data.referees"
          add="Add a referee"
          max={3}
          blank={{ name: '', position: '', address: '', phone: '', email: '' }}
          columns={[
            { key: 'name', label: 'Name', placeholder: 'e.g. Prof. Ama Mensah', span: 2 },
            { key: 'position', label: 'Position', placeholder: 'e.g. Dean, Faculty of Education', span: 2 },
            { key: 'address', label: 'Address', placeholder: 'e.g. University of Cape Coast, Cape Coast', span: 2 },
            { key: 'phone', label: 'Telephone', placeholder: 'e.g. 024 000 0000' },
            { key: 'email', label: 'Email', placeholder: 'name@ucc.edu.gh' },
          ]}
        />
      )
    case 'cvDate':
      return (
        <div className="max-w-xs">
          <Input type="date" {...register('data.cvDate')} aria-label="Date of CV" />
        </div>
      )
  }
}

function PersonalFields({ register, values, onRefill }: { register: UseFormRegister<Values>; values: CvData; onRefill: () => void }) {
  const age = ageOn(values.personal.dob, values.cvDate)
  return (
    <div className="space-y-4">
      <SubSection
        mark="a–f"
        title="Particulars"
        hint="Name, date of birth, sex, nationality and hometown, religion, marital status."
        action={
          <button type="button" onClick={onRefill} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-border hover:ring-primary/40">
            <UserRound className="size-3.5" /> Refill from HR record
          </button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="a. Name of staff" htmlFor="cv-name" className="sm:col-span-2">
            <Input id="cv-name" {...register('data.personal.name')} placeholder="Title, first name, other names, surname" />
          </Field>
          <Field label="b. Date of birth" htmlFor="cv-dob" hint={age !== null ? `Age ${age} on the date of the CV.` : 'Your age is printed beside it.'}>
            <Input id="cv-dob" type="date" {...register('data.personal.dob')} />
          </Field>
          <Field label="c. Sex" htmlFor="cv-sex">
            <NativeSelect id="cv-sex" {...register('data.personal.sex')}>
              <option value="">Choose…</option>
              <option>Male</option>
              <option>Female</option>
            </NativeSelect>
          </Field>
          <Field label="d. Nationality" htmlFor="cv-nat">
            <Input id="cv-nat" {...register('data.personal.nationality')} placeholder="e.g. Ghanaian" />
          </Field>
          <Field label="d. Hometown" htmlFor="cv-home">
            <Input id="cv-home" {...register('data.personal.hometown')} placeholder="e.g. Brakwa" />
          </Field>
          <Field label="e. Religion" htmlFor="cv-rel">
            <Input id="cv-rel" {...register('data.personal.religion')} placeholder="e.g. Christian" />
          </Field>
          <Field label="f. Marital status" htmlFor="cv-ms">
            <NativeSelect id="cv-ms" {...register('data.personal.maritalStatus')}>
              <option value="">Choose…</option>
              {['Single', 'Married', 'Separated', 'Divorced', 'Widowed'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </SubSection>

      <SubSection mark="g" title="Addresses" hint="Your permanent address, and your current address (preferably your College, Faculty/School, Directorate, Department, Centre or Unit).">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Permanent address" htmlFor="cv-padd">
            <Textarea id="cv-padd" rows={3} className="min-h-0" {...register('data.personal.permanentAddress')} placeholder="e.g. P. O. Box 12, Brakwa, Central Region" />
          </Field>
          <Field label="Current address" htmlFor="cv-cadd">
            <Textarea id="cv-cadd" rows={3} className="min-h-0" {...register('data.personal.currentAddress')} />
          </Field>
        </div>
      </SubSection>

      <SubSection mark="h" title="Email and telephone" hint="Lead with your institutional email address.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Institutional email" htmlFor="cv-email">
            <Input id="cv-email" type="email" {...register('data.personal.institutionalEmail')} placeholder="name@ucc.edu.gh" />
          </Field>
          <Field label="Other email" htmlFor="cv-email2">
            <Input id="cv-email2" type="email" {...register('data.personal.otherEmail')} />
          </Field>
          <Field label="Telephone number(s)" htmlFor="cv-phone" className="sm:col-span-2">
            <Input id="cv-phone" {...register('data.personal.phones')} placeholder="e.g. 024 000 0000, 020 000 0000" />
          </Field>
        </div>
      </SubSection>

      <SubSection mark="i" title="Web presence (domains)" hint="If applicable. Paste the full link to each profile.">
        <div className="grid gap-4 sm:grid-cols-2">
          {WEB_PARTS.map(([key, label]) => (
            <Field key={key} label={label} htmlFor={`cv-web-${key}`}>
              <Input id={`cv-web-${key}`} {...register(`data.personal.web.${key}`)} placeholder={key === 'orcid' ? 'e.g. 0000-0002-1825-0097' : 'https://…'} />
            </Field>
          ))}
        </div>
      </SubSection>
    </div>
  )
}

function RichParts({
  control,
  base,
  parts,
  numbering,
  suffix = '',
}: {
  control: Control<Values>
  base: 'data.publications' | 'data.papers'
  parts: ReadonlyArray<readonly [string, string]>
  numbering: 'roman' | 'alpha'
  suffix?: string
}) {
  const mark = (i: number) => (numbering === 'roman' ? ['i', 'ii', 'iii', 'iv', 'v'][i] : 'abcde'[i])
  return (
    <div className="space-y-4">
      {parts.map(([key, label], i) => (
        <SubSection key={key} mark={mark(i)} title={`${label}${suffix}`}>
          <Controller
            control={control}
            name={`${base}.${key}` as never}
            render={({ field }) => <RichTextEditor value={field.value as string} onChange={field.onChange} minHeight={100} placeholder="One entry per line, or a numbered list. Paste from Word if you have it there." />}
          />
        </SubSection>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Repeating rows

type Column = { key: string; label: string; placeholder?: string; span?: 1 | 2 | 3 | 4; check?: boolean; area?: boolean }

const SPAN = { 1: 'sm:col-span-1', 2: 'sm:col-span-2', 3: 'sm:col-span-3', 4: 'sm:col-span-4' } as const

/** "Add a workshop or conference" → "Workshop or conference". */
const itemName = (add: string) => {
  const t = add.replace(/^Add (a|an) /i, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function Rows({
  control,
  register,
  name,
  columns,
  blank,
  add,
  max,
  note,
}: FormProps & { name: string; columns: Array<Column>; blank: Record<string, unknown>; add: string; max?: number; note?: string }) {
  const { fields, append, remove, move } = useFieldArray({ control, name: name as never })
  const full = max !== undefined && fields.length >= max
  const item = itemName(add)
  // The entry's own words in its header, from the first column.
  const first = columns.find((c) => !c.check)?.key
  const rows = (useWatch({ control, name: name as never }) ?? []) as Array<Record<string, unknown>>
  return (
    <div className="space-y-3">
      {fields.length === 0 && (
        <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-7 text-center">
          <Inbox className="size-5 text-slate-400" />
          <p className="text-sm font-medium text-slate-600">Nothing added yet</p>
          <p className="text-xs text-muted-foreground">Use the button below to add your first entry.</p>
        </div>
      )}
      {fields.map((f, i) => {
        const summary = first ? String(rows[i]?.[first] ?? '').trim() : ''
        return (
          <div key={f.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-colors focus-within:border-primary/35">
            <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 py-2 pr-2 pl-3.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white font-mono text-[0.7rem] font-bold text-slate-600 ring-1 ring-border">{i + 1}</span>
              <p className="min-w-0 flex-1 truncate text-[0.8rem] font-semibold text-slate-700">{summary || <span className="font-normal text-muted-foreground">New {item.toLowerCase()}</span>}</p>
              <div className="flex shrink-0 gap-0.5">
                <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp />
                </IconButton>
                <IconButton label="Move down" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown />
                </IconButton>
                <IconButton label="Remove" onClick={() => remove(i)} danger>
                  <Trash2 />
                </IconButton>
              </div>
            </div>
            <div className="grid gap-4 p-4 sm:grid-cols-4">
              {columns.map((c) =>
                c.check ? (
                  <label key={c.key} className="flex items-center gap-2 self-end pb-2.5 text-sm text-slate-700">
                    <input type="checkbox" className="size-4 accent-primary" {...register(`${name}.${i}.${c.key}` as never)} />
                    {c.label}
                  </label>
                ) : (
                  <Field key={c.key} label={c.label} htmlFor={`${name}-${i}-${c.key}`} className={SPAN[c.span ?? 1]}>
                    {c.area ? (
                      <Textarea id={`${name}-${i}-${c.key}`} rows={2} className="min-h-0" placeholder={c.placeholder} {...register(`${name}.${i}.${c.key}` as never)} />
                    ) : (
                      <Input id={`${name}-${i}-${c.key}`} placeholder={c.placeholder} {...register(`${name}.${i}.${c.key}` as never)} />
                    )}
                  </Field>
                ),
              )}
            </div>
          </div>
        )
      })}
      <button
        type="button"
        disabled={full}
        onClick={() => append(blank as never)}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/30 bg-primary-soft/20 px-4 py-3 text-sm font-semibold text-primary transition-colors hover:border-primary/60 hover:bg-primary-soft/50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
      >
        <Plus className="size-4" /> {full ? `The format allows a maximum of ${max}` : add}
      </button>
      {note && !full && <p className="text-center text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

function IconButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex size-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:shadow-xs disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:shadow-none [&_svg]:size-3.5 ${danger ? 'hover:text-destructive' : 'hover:text-slate-900'}`}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- Design thumbnails

/** A sketch of each printout design (not to scale), for the design picker. */
function TemplateThumb({ id }: { id: CvTemplate }) {
  const accent = CV_TEMPLATE_INFO[id].accent
  const line = (w: string, extra = '') => <div className={`h-[3px] rounded-full bg-slate-200 ${extra}`} style={{ width: w }} />
  const lines = (n: number) => (
    <div className="space-y-[3px]">
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>{line(['92%', '80%', '86%', '70%'][i % 4]!)}</div>
      ))}
    </div>
  )
  const table = (head: string) => (
    <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[1px]" style={{ background: head }}>
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className={`h-[5px] ${i < 3 ? '' : 'bg-white'}`} style={i < 3 ? { background: head } : undefined} />
      ))}
    </div>
  )
  let body: React.ReactNode
  switch (id) {
    case 'official':
      body = (
        <>
          <div className="mb-1.5 flex flex-col items-center gap-[3px] border-b-2 border-black pb-1.5">
            <div className="h-[4px] w-[55%] rounded-full bg-black" />
            <div className="h-[3px] w-[35%] rounded-full bg-slate-500" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 space-y-[3px]">
              <div className="h-[3px] w-[45%] rounded-full bg-black" />
              {i === 1 ? <div className="pl-1.5">{table('#9ca3af')}</div> : <div className="pl-1.5">{lines(2)}</div>}
            </div>
          ))}
        </>
      )
      break
    case 'executive':
      body = (
        <>
          <div className="-mx-2 -mt-2 mb-2 space-y-[3px] px-2 py-2" style={{ background: accent }}>
            <div className="h-[2px] w-[30%] rounded-full bg-white/50" />
            <div className="h-[5px] w-[62%] rounded-full bg-white" />
            <div className="h-[3px] w-[45%] rounded-full bg-white/70" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 space-y-[3px]">
              <div className="border-b pb-[2px]" style={{ borderColor: accent }}>
                <div className="h-[3px] w-[45%] rounded-full" style={{ background: accent }} />
              </div>
              {lines(2)}
            </div>
          ))}
        </>
      )
      break
    case 'academic':
      body = (
        <>
          <div className="mb-1.5 flex flex-col items-center gap-[3px]">
            <div className="h-[5px] w-[60%] rounded-full bg-slate-800" />
            <div className="h-[2px] w-[30%] rounded-full bg-slate-400" />
            <div className="mt-[2px] w-full border-t-[3px] border-double border-slate-800" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 space-y-[3px]">
              <div className="border-b border-slate-800 pb-[2px]">
                <div className="h-[3px] w-[40%] rounded-full bg-slate-800" />
              </div>
              {[0, 1].map((j) => (
                <div key={j} className="flex gap-1">
                  <div className="h-[3px] w-[22%] rounded-full bg-slate-300" />
                  <div className="flex-1 space-y-[2px]">
                    {line('85%', 'bg-slate-400')}
                    {line('60%')}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )
      break
    case 'modern':
      body = (
        <>
          <div className="mb-[3px] flex items-end justify-between gap-1">
            <div className="flex-1 space-y-[3px]">
              <div className="h-[2px] w-[40%] rounded-full" style={{ background: accent }} />
              <div className="h-[5px] w-[80%] rounded-full bg-slate-800" />
              <div className="h-[3px] w-[50%] rounded-full" style={{ background: accent }} />
            </div>
            <div className="w-[30%] space-y-[2px]">
              {line('100%')}
              {line('80%', 'ml-auto')}
            </div>
          </div>
          <div className="mb-2 flex h-[2px]">
            <div className="w-[30%]" style={{ background: accent }} />
            <div className="flex-1 bg-slate-200" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 space-y-[3px]">
              <div className="flex items-center gap-1">
                <div className="size-[6px]" style={{ background: accent }} />
                <div className="h-[3px] w-[45%] rounded-full bg-slate-800" />
              </div>
              <div className="pl-[10px]">{i === 1 ? table(`${accent}33`) : lines(2)}</div>
            </div>
          ))}
        </>
      )
      break
    case 'timeline':
      body = (
        <>
          <div className="mb-2 space-y-[3px] border-l-[3px] pl-1.5" style={{ borderColor: accent }}>
            <div className="h-[5px] w-[60%] rounded-full bg-slate-800" />
            <div className="h-[3px] w-[45%] rounded-full" style={{ background: accent }} />
          </div>
          {[0, 1].map((i) => (
            <div key={i} className="mb-1.5">
              <div className="mb-[3px] flex items-center gap-1">
                <div className="size-[7px] rounded-full border-[1.5px]" style={{ borderColor: accent }} />
                <div className="h-[3px] w-[40%] rounded-full" style={{ background: accent }} />
              </div>
              <div className="ml-[3px] space-y-1.5 border-l pl-2" style={{ borderColor: `${accent}66` }}>
                {[0, 1].map((j) => (
                  <div key={j} className="relative space-y-[2px]">
                    <div className="absolute top-0 -left-[11px] size-[5px] rounded-full border bg-white" style={{ borderColor: accent }} />
                    <div className="h-[2px] w-[25%] rounded-full" style={{ background: accent }} />
                    {line('75%', 'bg-slate-400')}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </>
      )
      break
  }
  return (
    <div aria-hidden className="mx-auto aspect-[210/180] w-full overflow-hidden rounded-t-md bg-white p-2 shadow-[0_-1px_0_rgb(15_23_42/0.04),0_2px_8px_-2px_rgb(15_23_42/0.12)]">
      {body}
    </div>
  )
}

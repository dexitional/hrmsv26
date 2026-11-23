// Support services in the staff portal. Helpdesk & Support (/portal/support/it)
// covers every helpdesk category — data correction first, since staff are
// encouraged to report wrong records with proof — and Eduroam & Wi-Fi and
// Counselling have their own pages. Requests and replies are listed below.
import { useState } from 'react'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import {
  Banknote,
  ClipboardCheck,
  Cpu,
  FileWarning,
  Globe,
  HardDrive,
  HeartHandshake,
  Hammer,
  LifeBuoy,
  Mail,
  Plus,
  ShieldCheck,
  UserCog,
  Video,
  Wifi,
  Wrench,
  X,
} from 'lucide-react'
import { api } from '#/lib/api-client'
import { dateTime } from '#/lib/format'
import { serviceRequestSchema } from '#/lib/schemas'
import { DATA_FIELDS, HELPDESK_CATEGORIES, SUPPORT_LABELS } from '#/lib/support'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { useConfirm } from '#/components/admin/confirm'
import { FileField } from '#/components/admin/file-upload'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'
import { WifiKnowledgeBase } from '#/components/portal/support/wifi-knowledge-base'
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES } from '#/components/portal/labels'

type In = z.input<typeof serviceRequestSchema>
type Category = In['category']

const SERVICES: Record<
  string,
  {
    category: Category
    title: string
    description: string
    icon: typeof Wrench
    placeholder: string
    note?: string
    helpdesk?: boolean
  }
> = {
  it: {
    category: 'HARDWARE',
    helpdesk: true,
    title: 'Helpdesk & Support',
    description:
      'Ask for help from the right office: data corrections, finance and XPay, Zoom and Google accounts, internet, hardware and software, HR, estate repairs and audit.',
    icon: Wrench,
    placeholder: 'Describe what you need help with…',
  },
  eduroam: {
    category: 'EDUROAM',
    title: 'Eduroam & Wi-Fi',
    description: 'Eduroam accounts, password resets and campus Wi-Fi access.',
    icon: Wifi,
    placeholder: 'Please reset my Eduroam password…',
  },
  counselling: {
    category: 'COUNSELLING',
    title: 'Counselling',
    description: 'Confidential support from the University’s counselling team, for work or personal matters.',
    icon: HeartHandshake,
    placeholder: 'I would like to speak with a counsellor about…',
    note: 'Counselling requests are confidential: only the Directorate of Human Resource’s counselling staff can read them. Share as much or as little as you are comfortable with; they will contact you to arrange a session.',
  },
}

const ICONS: Record<string, typeof Wrench> = {
  DATA_CORRECTION: FileWarning,
  FINANCE_XPAY: Banknote,
  ZOOM: Video,
  GOOGLE: Mail,
  INTERNET: Globe,
  HARDWARE: HardDrive,
  SOFTWARE: Cpu,
  HR: UserCog,
  ESTATE: Hammer,
  AUDIT: ShieldCheck,
}

const PLACEHOLDERS: Record<string, string> = {
  FINANCE_XPAY: 'My October salary is short by…',
  ZOOM: 'I need a licensed Zoom account for lectures…',
  GOOGLE: 'I cannot sign in to my UCC email…',
  INTERNET: 'The network point in my office has stopped working…',
  HARDWARE: 'My office printer jams on every page…',
  SOFTWARE: 'Please install SPSS on my office computer…',
  HR: 'I would like to know how to…',
  ESTATE: 'The air conditioner in Room 12 is leaking…',
  AUDIT: 'I have a query about the audit of…',
}

export const Route = createFileRoute('/portal/support/$category')({
  beforeLoad: ({ params }) => {
    if (!SERVICES[params.category]) throw notFound()
  },
  component: Support,
})

type R = Record<string, any>

function Support() {
  const { category } = Route.useParams()
  const { staff } = Route.useRouteContext()
  return category === 'eduroam' ? (
    <WifiKnowledgeBase institutionalEmail={staff.uccMail} />
  ) : (
    <SupportRequests key={category} category={category} />
  )
}

function SupportRequests({ category }: { category: string }) {
  const service = SERVICES[category]!
  const [open, setOpen] = useState<Category | null>(null)
  const { confirm, dialog } = useConfirm()
  const { data, isLoading } = useQuery({
    queryKey: ['portal', 'requests', category],
    queryFn: () =>
      api.get<Array<R>>('/portal/requests', service.helpdesk ? { group: 'helpdesk' } : { category: service.category }),
  })
  const close = useSave((id: number) => api.post(`/portal/requests/${id}/close`), {
    invalidate: ['portal'],
    success: 'Request closed',
  })
  const Icon = service.icon
  const requests = (
    <>
      {isLoading ? (
        <CardSkeleton />
      ) : !data?.length ? (
        <EmptyState
          icon={LifeBuoy}
          title="No requests yet"
          description="Raise a request and follow the response here."
          action={
            <Button variant="outline" onClick={() => setOpen(service.category)}>
              <Plus /> New request
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {data.map((r) => (
            <Card key={r.id}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                      {service.helpdesk && (
                        <Badge dot={false} tone={r.category === 'DATA_CORRECTION' ? 'warning' : 'brand'}>
                          {SUPPORT_LABELS[r.category] ?? r.category}
                        </Badge>
                      )}
                      {r.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      #{r.id} · {dateTime(r.createdAt)}
                    </p>
                  </div>
                  <span className="flex items-center gap-2">
                    <Badge tone={REQUEST_STATUS_TONES[r.status] ?? 'neutral'}>
                      {REQUEST_STATUS_LABELS[r.status] ?? r.status}
                    </Badge>
                    {r.status !== 'CLOSED' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          confirm({
                            title: 'Close this request?',
                            description: 'Close it if you no longer need help with it.',
                            confirmLabel: 'Close request',
                            onConfirm: () => close.mutateAsync(r.id),
                          })
                        }
                      >
                        <X /> Close
                      </Button>
                    )}
                  </span>
                </div>
                {r.dataField && (
                  <dl className="grid gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="eyebrow">To correct</dt>
                      <dd className="font-semibold text-slate-800">{r.dataField}</dd>
                    </div>
                    <div>
                      <dt className="eyebrow">Record says</dt>
                      <dd className="text-slate-700">{r.currentValue || '—'}</dd>
                    </div>
                    <div>
                      <dt className="eyebrow">Should say</dt>
                      <dd className="font-semibold text-success">{r.correctValue || '—'}</dd>
                    </div>
                  </dl>
                )}
                <p className="text-sm break-words whitespace-pre-line text-slate-700">{r.description}</p>
                {r.attachment && (
                  <a
                    href={r.attachment}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    <ClipboardCheck className="size-3.5" /> {r.attachmentName ?? 'Attachment'}
                  </a>
                )}
                {r.response && (
                  <div className="rounded-xl border-l-4 border-primary bg-primary-soft/50 px-4 py-3">
                    <p className="eyebrow mb-1">Response · {dateTime(r.respondedAt)}</p>
                    <p className="text-sm break-words whitespace-pre-line text-slate-800">{r.response}</p>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </>
  )
  return (
    <>
      {dialog}
      <RequestDialog
        category={open}
        onClose={() => setOpen(null)}
        placeholder={service.placeholder}
        note={service.note}
        helpdesk={service.helpdesk}
      />
      <PageHeader
        eyebrow="Support services"
        title={
          <span className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-secondary-light text-secondary-light-foreground">
              <Icon className="size-5" />
            </span>
            {service.title}
          </span>
        }
        description={service.description}
        actions={
          <Button onClick={() => setOpen(service.category)}>
            <Plus /> New request
          </Button>
        }
      />

      {service.helpdesk && (
        <>
          <button
            type="button"
            onClick={() => setOpen('DATA_CORRECTION')}
            className="group mb-4 flex w-full items-center gap-4 rounded-2xl border border-warning/40 bg-warning-light/60 px-5 py-4 text-left transition hover:shadow-md"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-warning-light-foreground shadow-sm">
              <FileWarning className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-slate-900">Is something in your HR record wrong?</span>
              <span className="block text-sm text-slate-600">
                Your name, date of birth, rank, bank details, relatives… Request a correction and attach proof (birth
                certificate, Ghana Card, appointment letter). HR checks it and updates your record.
              </span>
            </span>
            <span className="hidden shrink-0 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white group-hover:bg-primary sm:block">
              Request a correction
            </span>
          </button>
          <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {HELPDESK_CATEGORIES.filter((c) => c.code !== 'DATA_CORRECTION').map((c) => {
              const CIcon = ICONS[c.code] ?? LifeBuoy
              return (
                <button
                  key={c.code}
                  type="button"
                  title={c.hint}
                  onClick={() => setOpen(c.code)}
                  className="flex flex-col items-start gap-2 rounded-xl border bg-white p-3.5 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                >
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <CIcon className="size-4" />
                  </span>
                  <span className="text-sm leading-tight font-semibold text-slate-800">{c.label}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{c.hint}</span>
                </button>
              )
            })}
          </div>
          <h2 className="eyebrow mb-3">Your requests</h2>
        </>
      )}

      {requests}
    </>
  )
}

const blank = (category: Category): In => ({
  category,
  title: '',
  description: '',
  attachment: '',
  attachmentName: '',
  dataField: '',
  currentValue: '',
  correctValue: '',
})

function RequestDialog({
  category,
  onClose,
  placeholder,
  note,
  helpdesk,
}: {
  category: Category | null
  onClose: () => void
  placeholder: string
  note?: string
  helpdesk?: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<In>({
    resolver: zodResolver(serviceRequestSchema),
    values: blank(category ?? 'HARDWARE'),
  })
  const current = String(watch('category') ?? category)
  const correction = current === 'DATA_CORRECTION'
  const save = useSave((d: In) => api.post('/portal/requests', d), {
    invalidate: ['portal'],
    success: correction ? 'Correction request sent to HR' : 'Request sent',
    onDone: () => (reset(), onClose()),
    onError: setError,
  })
  const label = SUPPORT_LABELS[current] ?? 'support'
  return (
    <FormDialog
      open={Boolean(category)}
      onOpenChange={(o) => !o && (onClose(), setError(null))}
      title={correction ? 'Request a correction to your record' : `New ${label.toLowerCase()} request`}
      description={
        correction
          ? 'Tell HR what is wrong and what it should be, and attach proof. You will be told in your inbox when it is corrected.'
          : (note ?? HELPDESK_CATEGORIES.find((c) => c.code === current)?.hint)
      }
      submitLabel={correction ? 'Send correction request' : 'Send request'}
      busy={save.isPending}
      error={error}
      onSubmit={handleSubmit((d) => save.mutate(d))}
    >
      {helpdesk && (
        <Field label="Category" required className="sm:col-span-2">
          <NativeSelect {...register('category')}>
            {HELPDESK_CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {correction && (
        <>
          <Field label="What needs correcting" required error={errors.dataField?.message} className="sm:col-span-2">
            <NativeSelect {...register('dataField')}>
              <option value="">Choose…</option>
              {DATA_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="What your record says now" error={errors.currentValue?.message}>
            <Input {...register('currentValue')} placeholder="e.g. 12 March 1978" />
          </Field>
          <Field label="What it should say" required error={errors.correctValue?.message}>
            <Input {...register('correctValue')} placeholder="e.g. 21 March 1978" />
          </Field>
        </>
      )}
      <Field label="Subject" required error={errors.title?.message} className="sm:col-span-2">
        <Input {...register('title')} placeholder={correction ? 'e.g. Correct my date of birth' : undefined} />
      </Field>
      <Field label="Details" required error={errors.description?.message} className="sm:col-span-2">
        <Textarea
          rows={correction ? 3 : 5}
          {...register('description')}
          placeholder={
            correction
              ? 'Anything HR should know, e.g. where the error came from…'
              : (PLACEHOLDERS[current] ?? placeholder)
          }
        />
      </Field>
      {current !== 'COUNSELLING' && (
        <Field
          label={correction ? 'Proof' : 'Attachment (optional)'}
          required={correction}
          error={errors.attachment?.message}
          hint={
            correction
              ? 'A PDF or photo of the document that shows the correct information.'
              : 'A screenshot or document that helps explain the problem'
          }
          className="sm:col-span-2"
        >
          <Controller
            control={control}
            name="attachment"
            render={({ field }) => (
              <FileField
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                endpoint="/portal/files"
                value={{ url: (field.value as string) || null, name: (watch('attachmentName') as string) || null }}
                onChange={(f) => (field.onChange(f.url ?? ''), setValue('attachmentName', f.name ?? ''))}
              />
            )}
          />
        </Field>
      )}
    </FormDialog>
  )
}

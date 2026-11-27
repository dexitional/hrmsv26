import { useState } from 'react'
import { CalendarCheck, CalendarClock, CalendarPlus } from 'lucide-react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Printer } from 'lucide-react'
import { api } from '#/lib/api-client'
import { Input } from '#/components/ui/input'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { properName } from '#/lib/text-case'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { EmptyState, PageHeader, StaffCell } from '#/components/admin/page'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { SupervisorFormEditor } from '#/components/appraisal/supervisor-form-editor'
import { AppraisalWorkflow, SelfFormStatus, SelfFormView, SupervisorFormStatus, SupervisorFormView } from '#/components/appraisal/shared'

export const Route = createFileRoute('/portal/manage/appraisals/$staffNo/$year')({ component: AppraiseStaff })

// The supervisor reads the staff member's self-appraisal (Form A), then
// completes Form B, which also countersigns Form A and locks it. (The API's
// `formA` is the supervisor's form and `formB` the self-appraisal.)
function AppraiseStaff() {
  const { staffNo, year } = Route.useParams()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<string | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['portal', 'appraise', staffNo, year], queryFn: () => api.get<Record<string, any>>(`/portal/manage/appraisals/${staffNo}/${year}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!data) return <EmptyState title="Not found" />
  const { staff, formA: supervisorForm, formB: selfForm } = data
  const selfOpen = selfForm && Number(selfForm.appStatus) < 2
  // Form B can be written (or changed) once the self-appraisal is in, until the staff member signs it.
  const supervisorOpen = Boolean(selfForm) && (!supervisorForm || Number(supervisorForm.status) < 2)
  const current = tab ?? (selfOpen && !supervisorForm ? 'self' : 'supervisor')
  return (
    <>
      <PageHeader
        back={{ to: '/portal/manage/appraisals', label: 'Appraisal manager' }}
        eyebrow={`Year under review · ${year}`}
        title={<StaffCell link={false} staffNo={staff.staffNo} name={staff.fullName} sub={[properName(staff.jobTitle), properName(staff.unitName)].filter(Boolean).join(' · ')} />}
        meta={
          <>
            <span className="text-xs text-muted-foreground">Form A</span> <SelfFormStatus status={selfForm ? Number(selfForm.appStatus) : null} />
            <span className="ml-2 text-xs text-muted-foreground">Form B</span> <SupervisorFormStatus status={supervisorForm ? Number(supervisorForm.status) : null} />
          </>
        }
      />
      <div className="mb-5">
        <AppraisalWorkflow
          steps={data.workflow}
          actions={
            supervisorForm && (
              <div className="flex flex-wrap justify-end gap-1.5">
                {Number(supervisorForm.status) < 2 && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setStep('schedule')}>
                      <CalendarPlus /> {supervisorForm.meetingAt ? 'Reschedule meeting' : 'Schedule meeting'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setStep('held')}>
                      <CalendarCheck /> Meeting held
                    </Button>
                  </>
                )}
                {Number(supervisorForm.status) >= 2 && (
                  <Button size="sm" variant="outline" onClick={() => setStep('expectations')}>
                    <CalendarClock /> {supervisorForm.expectationsAt ? 'Reschedule expectations meeting' : 'Schedule expectations meeting'}
                  </Button>
                )}
              </div>
            )
          }
        />
      </div>
      <StepDialog staffNo={staff.staffNo} year={year} step={step} staffName={staff.fullName} onClose={() => setStep(null)} />
      <Tabs value={current} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="self">Self-appraisal (Form A)</TabsTrigger>
          <TabsTrigger value="supervisor">Appraisal (Form B)</TabsTrigger>
        </TabsList>

        <TabsContent value="self">
          {!selfForm ? (
            <EmptyState title={`No ${year} self-appraisal yet`} description="The staff member fills it from their portal. You complete Form B once it is in." />
          ) : (
            <div className="space-y-4">
              {!selfOpen && (
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" onClick={() => window.open(`/print/self-appraisal/${selfForm.id}?from=manage`, '_blank')}>
                    <Printer /> Print Form A
                  </Button>
                </div>
              )}
              {selfOpen && (
                <Card className="border-primary/30">
                  <CardBody className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-700">
                      {staff.fullName} can still change this. Completing Form B countersigns it and locks it.
                    </p>
                    <Button onClick={() => setTab('supervisor')}>
                      {supervisorForm ? 'Open Form B' : 'Complete Form B'} <ArrowRight />
                    </Button>
                  </CardBody>
                </Card>
              )}
              <SelfFormView form={selfForm} />
            </div>
          )}
        </TabsContent>

        <TabsContent value="supervisor">
          {supervisorForm && !editing ? (
            <div className="space-y-4">
              {supervisorOpen && (
                <Card>
                  <CardBody className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-700">Waiting for {staff.fullName} to comment and sign. You can still change it until they do.</p>
                    <Button variant="outline" onClick={() => setEditing(true)}>
                      Edit appraisal
                    </Button>
                  </CardBody>
                </Card>
              )}
              <SupervisorFormView form={supervisorForm} />
            </div>
          ) : !selfForm ? (
            <EmptyState
              title="Waiting for the self-appraisal"
              description={`${staff.fullName} has not submitted their ${year} self-appraisal (Form A). You complete Form B after reading it; doing so countersigns it.`}
            />
          ) : supervisorOpen ? (
            <SupervisorFormEditor
              staffNo={staff.staffNo}
              year={year}
              form={data.form}
              existing={supervisorForm}
              staffName={staff.fullName}
              onDone={() => (setEditing(false), navigate({ to: '/portal/manage/appraisals' }))}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    </>
  )
}

type Step = 'schedule' | 'held' | 'expectations'

/** The appraisal process after Form B: the meeting, and next year's expectations meeting. */
function StepDialog({ staffNo, year, step, staffName, onClose }: { staffNo: number; year: string; step: Step | null; staffName: string; onClose: () => void }) {
  const [at, setAt] = useState('')
  const [venue, setVenue] = useState('')
  const [on, setOn] = useState(new Date().toISOString().slice(0, 10))
  const [error, setError] = useState<string | null>(null)
  const meta = {
    schedule: { title: 'Schedule the appraisal meeting', hint: `${staffName} is told of it in their portal inbox.`, done: 'Meeting scheduled' },
    held: { title: 'Record the appraisal meeting as held', hint: 'The date you met to discuss the appraisal.', done: 'Meeting recorded' },
    expectations: { title: 'Schedule the expectations meeting', hint: `To discuss ${staffName}’s performance expectations for the coming year. They are told in their portal inbox.`, done: 'Expectations meeting scheduled' },
  }
  const m = step ? meta[step] : null
  const save = useSave(() => api.post(`/portal/manage/appraisals/${staffNo}/${year}/meeting`, step === 'held' ? { step, on } : { step, at, venue }), {
    invalidate: ['portal'],
    success: m?.done ?? 'Saved',
    onDone: () => (onClose(), setError(null)),
    onError: setError,
  })
  return (
    <FormDialog
      open={Boolean(step)}
      onOpenChange={(o) => !o && (onClose(), setError(null))}
      title={m?.title ?? ''}
      description={m?.hint}
      submitLabel="Save"
      busy={save.isPending}
      error={error}
      onSubmit={(e) => {
        e.preventDefault()
        if (step !== 'held' && !at) return setError('Pick the date and time.')
        save.mutate(undefined)
      }}
    >
      {step === 'held' ? (
        <Field label="Held on" required className="sm:col-span-2">
          <Input type="date" value={on} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setOn(e.target.value)} />
        </Field>
      ) : (
        <>
          <Field label="Date and time" required>
            <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </Field>
          <Field label="Venue">
            <Input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Director’s office" />
          </Field>
        </>
      )}
    </FormDialog>
  )
}

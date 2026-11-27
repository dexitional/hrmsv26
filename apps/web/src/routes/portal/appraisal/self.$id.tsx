import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Lock, Pencil, Printer } from 'lucide-react'
import { api } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { Card, CardBody } from '#/components/ui/card'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { SelfFormStatus, SelfFormView } from '#/components/appraisal/shared'
import { SelfAppraisalForm } from '#/components/appraisal/self-form'

export const Route = createFileRoute('/portal/appraisal/self/$id')({ component: SelfAppraisal })

// The staff member's self-appraisal (Form A). It stays editable until the
// supervisor countersigns it, which happens when they complete Form B.
function SelfAppraisal() {
  const { id } = Route.useParams()
  const [editing, setEditing] = useState(false)
  const { data: f, isLoading } = useQuery({ queryKey: ['portal', 'self-appraisal', id], queryFn: () => api.get<Record<string, any>>(`/portal/appraisal/b/${id}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!f) return <EmptyState title="Self-appraisal not found" />
  const open = Number(f.appStatus) < 2
  return (
    <>
      <PageHeader
        back={{ to: '/portal/appraisal', label: 'Appraisal' }}
        eyebrow="Form A"
        title={`Self-appraisal ${f.year}`}
        meta={<SelfFormStatus status={Number(f.appStatus)} />}
        actions={
          !editing &&
          (open ? (
            <Button onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
          ) : (
            // Printable once countersigned.
            <Button variant="outline" onClick={() => window.open(`/print/self-appraisal/${f.id}`, '_blank')}>
              <Printer /> Print
            </Button>
          ))
        }
      />
      {!editing && (
        <Card className={open ? 'mb-4 border-primary/30' : 'mb-4'}>
          <CardBody className="flex items-start gap-3 text-sm text-slate-700">
            {open ? (
              <>
                <Pencil className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>You can still change this. It locks when your supervisor countersigns it, which they do when they complete your appraisal (Form B).</span>
              </>
            ) : (
              <>
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>
                  Countersigned by your supervisor{f.supSignedAt ? ` on ${date(f.supSignedAt)}` : ''}, so it can no longer be changed.
                </span>
              </>
            )}
          </CardBody>
        </Card>
      )}
      {editing ? <SelfAppraisalForm existing={f} year={f.year} /> : <SelfFormView form={f} />}
    </>
  )
}

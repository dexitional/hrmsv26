// Forms → Accommodation → one of the staff member's applications.
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Printer, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { CATEGORY_INFO } from '#/lib/accommodation'
import { api, errorMessage } from '#/lib/api-client'
import { Button } from '#/components/ui/button'
import { useConfirm } from '#/components/admin/confirm'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { ACCOMMODATION_KEY, AccommodationStatusBadge, ApplicationDetails } from '#/components/accommodation/application-view'
import type { Application } from '#/components/accommodation/application-view'

export const Route = createFileRoute('/portal/forms/accommodation/$id')({
  head: () => ({ meta: [{ title: 'Accommodation application · Staff portal · UCC HRMS' }] }),
  component: MyApplication,
})

function MyApplication() {
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const { data: a, isLoading } = useQuery({ queryKey: [...ACCOMMODATION_KEY, Number(id)], queryFn: () => api.get<Application>(`/portal/accommodation/${id}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!a) return <EmptyState title="Application not found" />
  const editable = a.status === 'SUBMITTED'
  const withdraw = () =>
    confirm({
      title: 'Withdraw this application?',
      description: 'It will no longer be considered. You can apply again afterwards.',
      confirmLabel: 'Withdraw',
      danger: true,
      onConfirm: async () => {
        try {
          await api.post(`/portal/accommodation/${a.id}/withdraw`)
          await queryClient.invalidateQueries({ queryKey: ACCOMMODATION_KEY })
          toast.success('Your application was withdrawn.')
          await navigate({ to: '/portal/forms/accommodation' })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
    })
  return (
    <>
      {dialog}
      <PageHeader
        back={{ to: '/portal/forms/accommodation', label: 'Accommodation' }}
        eyebrow={CATEGORY_INFO[a.category].form}
        title={`Accommodation application #${a.id}`}
        meta={<AccommodationStatusBadge status={a.status} />}
        actions={
          <>
            <Button variant="outline" onClick={() => window.open(`/print/accommodation/${a.id}?from=portal`, '_blank')}>
              <Printer /> Print
            </Button>
            {editable && (
              <>
                <Button variant="outline" onClick={withdraw}>
                  <Undo2 /> Withdraw
                </Button>
                <Button asChild>
                  <Link to="/portal/forms/accommodation/apply" search={{ id: a.id }}>
                    <Pencil /> Change
                  </Link>
                </Button>
              </>
            )}
          </>
        }
      />
      {editable && (
        <p className="mb-5 rounded-xl bg-primary-soft/60 px-4 py-3 text-sm text-slate-700">
          You can change or withdraw this application until the Directorate of Human Resource takes it up for review.
        </p>
      )}
      <ApplicationDetails a={a} />
    </>
  )
}

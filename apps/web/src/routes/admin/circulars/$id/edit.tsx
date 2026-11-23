import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { api } from '#/lib/api-client'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { FormSkeleton } from '#/components/admin/skeletons'
import { CircularForm } from '#/components/circulars/circular-form'
import { CircularContentForm } from '#/components/circulars/circular-content-form'
import { useCan } from '#/components/admin/session'

export const Route = createFileRoute('/admin/circulars/$id/edit')({ component: EditCircular })

function EditCircular() {
  const { id } = Route.useParams()
  const canEdit = useCan('circulars', 'edit')
  const { data, isLoading } = useQuery({ queryKey: ['circulars', id], queryFn: () => api.get<Record<string, any>>(`/circulars/${id}`) })
  return (
    <>
      <PageHeader back={{ to: '/admin/circulars/$id', label: 'Circular', params: { id } }} title={data ? `Edit “${data.subject}”` : 'Edit circular'} />
      {!canEdit ? <EmptyState title="You do not have permission to edit circulars" /> : isLoading ? <FormSkeleton /> : !data ? <EmptyState title="Circular not found" /> : data.progress?.running ? <EmptyState title="This circular is still being sent" description="You can edit it when sending finishes." /> : data.stage === 'DRAFT' ? <CircularForm circular={data} /> : <CircularContentForm key={id} circular={data} />}
    </>
  )
}

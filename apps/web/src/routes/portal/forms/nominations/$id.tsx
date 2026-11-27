// Forms → Award nomination → one of the nominations I have made.
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Printer, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errorMessage } from '#/lib/api-client'
import { Button } from '#/components/ui/button'
import { useConfirm } from '#/components/admin/confirm'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { ProfileSkeleton } from '#/components/admin/skeletons'
import { NOMINATIONS_KEY, NominationStatusBadge, NominationView } from '#/components/nominations/nomination-view'
import type { Nomination } from '#/components/nominations/nomination-view'

export const Route = createFileRoute('/portal/forms/nominations/$id')({
  head: () => ({ meta: [{ title: 'Award nomination · Staff portal · UCC HRMS' }] }),
  component: MyNomination,
})

function MyNomination() {
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const { data: n, isLoading } = useQuery({ queryKey: [...NOMINATIONS_KEY, Number(id)], queryFn: () => api.get<Nomination>(`/portal/nominations/${id}`) })
  if (isLoading) return <ProfileSkeleton />
  if (!n) return <EmptyState title="Nomination not found" />
  const open = n.status === 'SUBMITTED'
  return (
    <>
      {dialog}
      <PageHeader
        back={{ to: '/portal/forms/nominations', label: 'Award nomination' }}
        eyebrow={`Staff Reward and Recognition · ${n.year}`}
        title={`Nomination of ${n.nomineeName}`}
        meta={<NominationStatusBadge status={n.status} />}
        actions={
          <>
            <Button variant="outline" onClick={() => window.open(`/print/nomination/${n.id}?from=portal`, '_blank')}>
              <Printer /> Print
            </Button>
            {open && (
              <>
                <Button
                  variant="outline"
                  onClick={() =>
                    confirm({
                      title: 'Withdraw this nomination?',
                      description: 'It will no longer be considered.',
                      confirmLabel: 'Withdraw',
                      danger: true,
                      onConfirm: async () => {
                        try {
                          await api.post(`/portal/nominations/${n.id}/withdraw`)
                          await queryClient.invalidateQueries({ queryKey: NOMINATIONS_KEY })
                          toast.success('Nomination withdrawn.')
                          await navigate({ to: '/portal/forms/nominations' })
                        } catch (err) {
                          toast.error(errorMessage(err))
                        }
                      },
                    })
                  }
                >
                  <Undo2 /> Withdraw
                </Button>
                <Button asChild>
                  <Link to="/portal/forms/nominations/new" search={{ id: n.id }}>
                    <Pencil /> Change
                  </Link>
                </Button>
              </>
            )}
          </>
        }
      />
      {open && <p className="mb-5 rounded-xl bg-primary-soft/60 px-4 py-3 text-sm text-slate-700">You can change or withdraw this nomination until the Directorate of Human Resource takes it up.</p>}
      {n.hrRemark && n.status !== 'SUBMITTED' && <p className="mb-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">HR remark: {n.hrRemark}</p>}
      <NominationView n={n} fileHref={(path) => `/api/portal/nominations/${n.id}/file?path=${encodeURIComponent(path)}`} />
    </>
  )
}

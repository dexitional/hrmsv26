import { useEffect } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, Download, ExternalLink, FileText } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Button } from '#/components/ui/button'
import { EmptyState } from '#/components/admin/page'
import { ProfileSkeleton } from '#/components/admin/skeletons'

export const Route = createFileRoute('/portal/circulars/$id')({ component: Circular })

function Circular() {
  const { id } = Route.useParams()
  const queryClient = useQueryClient()
  const {
    data: c,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['portal', 'circular', id],
    queryFn: () => api.get<Record<string, any>>(`/portal/circulars/${id}`),
  })
  // Opening it marks it read: refresh the counts.
  useEffect(() => {
    if (c) {
      void queryClient.invalidateQueries({ queryKey: ['portal', 'overview'] })
      void queryClient.invalidateQueries({ queryKey: ['portal', 'circulars'] })
    }
  }, [c, queryClient])
  if (isLoading) return <ProfileSkeleton />
  if (error) return <EmptyState title="Circular unavailable" description={errorMessage(error)} />
  if (!c) return <EmptyState title="Circular not found" />
  const inline = String(c.pdfUrl ?? '').includes('/api/circulars/public/')
  return (
    <div className="space-y-6 text-primary">
      <nav aria-label="Back to circulars" className="flex items-center justify-between gap-3">
        <Link
          to="/portal/circulars"
          className="inline-flex items-center gap-2 rounded-full text-xs font-semibold text-muted-foreground transition hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <ArrowLeft className="size-4" /> All circulars
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1 text-[11px] text-muted-foreground">
          <Check className="size-3" /> Read
        </span>
      </nav>

      <article
        id="circular-notice"
        aria-labelledby="circular-heading"
        className="scroll-mt-6 overflow-hidden rounded-[26px] border border-border bg-white"
      >
        <header className="border-b border-border bg-primary-soft px-5 py-4 sm:px-8 sm:py-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 max-w-3xl">
              <p className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em] text-primary/70 uppercase">
                <span className="h-4 w-1 rounded-full bg-secondary-strong" /> Directorate of Human Resource
              </p>
              <h1
                id="circular-heading"
                className="text-xl leading-tight font-semibold tracking-[-0.025em] break-words sm:text-2xl"
              >
                {c.subject}
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                {c.pdfUrl
                  ? 'Read the notice, explore the attached document and keep a copy for your records.'
                  : 'Read the full notice from the Directorate of Human Resource below.'}
              </p>
            </div>
            <div className="flex max-w-full shrink-0 flex-col items-start gap-2 text-xs text-muted-foreground sm:items-end">
              {c.letterNo && (
                <span className="max-w-full rounded-full border border-white/80 bg-white/65 px-3 py-1.5 font-mono text-[11px] break-all">
                  Ref. {c.letterNo}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" />
                <time dateTime={c.publishedAt?.slice(0, 10)}>{date(c.publishedAt, 'long')}</time>
              </span>
            </div>
          </div>
        </header>
        <div className="px-5 py-6 sm:px-8 sm:py-8">
          <div className="max-w-[80ch] text-[15px] leading-[1.9] break-words whitespace-pre-line text-muted-foreground">
            {c.message || 'The full circular is available in the attached document below.'}
          </div>
          {c.pdfUrl && (
            <a
              href="#circular-document"
              className="mt-5 inline-flex items-center gap-2 border-b border-secondary-strong pb-1 text-xs font-medium transition hover:text-primary-hover"
            >
              View attached document <ArrowUpRight className="size-3.5" />
            </a>
          )}
        </div>
      </article>

      {c.pdfUrl && (
        <section
          id="circular-document"
          aria-labelledby="document-heading"
          className="scroll-mt-6 overflow-hidden rounded-[22px] border border-border bg-white"
        >
          <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary-soft">
                <FileText className="size-5 text-primary" />
              </span>
              <div className="min-w-0">
                <p className="mb-0.5 text-[10px] tracking-widest text-subtle-foreground uppercase">Attached document</p>
                <h2 id="document-heading" className="text-sm font-semibold break-all">
                  {c.attachmentName ?? 'Circular document'}
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild className="border-border text-primary shadow-none">
                <a href={c.pdfUrl} target="_blank" rel="noreferrer">
                  <ExternalLink /> Open document
                </a>
              </Button>
              <Button size="sm" asChild className="bg-primary text-primary-foreground shadow-none hover:bg-primary-hover">
                <a href={c.pdfUrl} download>
                  <Download /> Download
                </a>
              </Button>
            </div>
          </header>
          {inline ? (
            <iframe
              src={c.pdfUrl}
              title={c.subject}
              className="h-[75dvh] min-h-[24rem] w-full border-t border-border bg-muted"
            />
          ) : (
            <div className="border-t border-border/60 bg-accent/40 px-5 py-8 text-sm text-muted-foreground sm:px-8">
              Use Open document to view this attachment.
            </div>
          )}
        </section>
      )}
    </div>
  )
}

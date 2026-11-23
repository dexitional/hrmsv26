import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowUpRight, ChevronLeft, ChevronRight, Megaphone } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { date } from '#/lib/format'
import { Pagination, SearchInput, Toolbar } from '#/components/admin/data-table'
import { EmptyState, PageHeader } from '#/components/admin/page'
import { CardSkeleton } from '#/components/admin/skeletons'

export const Route = createFileRoute('/portal/circulars/')({ component: MyCirculars })

function MyCirculars() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['portal', 'circulars', { q, page }],
    queryFn: () => api.get<Page<Record<string, any>> & { unread: number }>('/portal/circulars', { q, page }),
    placeholderData: keepPreviousData,
  })
  return (
    <>
      <PageHeader
        eyebrow="Staff services"
        title="Circulars"
        description={
          data
            ? `Notices from the Directorate of Human Resource · ${data.unread} unread`
            : 'Notices from the Directorate of Human Resource'
        }
      />
      <Toolbar>
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Subject, reference or message…" />
      </Toolbar>
      <section aria-label="Circular notices">
        <div className="mb-5 flex items-center justify-between gap-4 border-t border-[#e5e1e7] pt-5">
          <h2 className="text-lg font-semibold tracking-tight text-[#32134b]">
            {q ? 'Search results' : 'Latest circulars'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous circulars"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage((p) => p - 1)}
              className="flex size-9 items-center justify-center rounded-full border border-[#e5e1e7] bg-white text-[#50316b] transition hover:bg-[#f3edf7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#50316b] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next circulars"
              disabled={!data || page * data.pageSize >= data.total || isFetching}
              onClick={() => setPage((p) => p + 1)}
              className="flex size-9 items-center justify-center rounded-full bg-[#583875] text-white transition hover:bg-[#422658] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#50316b] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert" className="rounded-2xl border border-pink-200 bg-pink-50 p-5 text-sm text-pink-900">
            {errorMessage(error)}
          </p>
        ) : isLoading ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <CardSkeleton key={key} lines={6} />
            ))}
          </div>
        ) : !data?.data.length ? (
          <EmptyState icon={Megaphone} title="No circulars" description="Circulars sent to you appear here." />
        ) : (
          <ul className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3" aria-busy={isFetching}>
            {data.data.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link
                  to="/portal/circulars/$id"
                  params={{ id: String(c.id) }}
                  aria-label={`Read circular: ${c.subject}`}
                  className="group flex h-full min-h-[276px] flex-col rounded-[18px] border border-[#e1dee4] bg-white px-6 pt-6 pb-4 text-[#32134b] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-[#bcaacb] hover:shadow-[0_8px_24px_-16px_#58387566] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#583875] motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] font-medium leading-5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#eee6f4] px-2 text-[#583875]">
                      <span className="size-1.5 rounded-full bg-current" />
                      {Number(c.isRead) ? 'Circular' : 'New circular'}
                    </span>
                    {c.letterNo && (
                      <span
                        title={c.letterNo}
                        className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#fce5d2] px-2 text-[#b16c35]"
                      >
                        <span className="size-1.5 shrink-0 rounded-full bg-current" />
                        <span className="truncate">{c.letterNo}</span>
                      </span>
                    )}
                    {Number(c.hasAttachment) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#eff4ce] px-2 text-[#758c29]">
                        <span className="size-1.5 rounded-full bg-current" />
                        Attachment
                      </span>
                    )}
                  </div>
                  <h3 className="mb-2 line-clamp-2 text-[20px] leading-[1.35] font-semibold tracking-[-0.025em] break-words">
                    {c.subject}
                  </h3>
                  <p className="mb-5 line-clamp-3 text-[15px] leading-[1.65] break-words text-[#68636c]">
                    {c.excerpt || 'Open this circular to read the full notice and any attached documents.'}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#eeecef] pt-4">
                    <span className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold">
                      <span className="flex size-8 items-center justify-center rounded-full border border-[#e8e4eb] transition-colors group-hover:border-[#583875] group-hover:bg-[#f3edf7]">
                        <ArrowUpRight className="size-4" />
                      </span>
                      Learn more
                    </span>
                    <time dateTime={c.publishedAt?.slice(0, 10)} className="text-right text-[11px] text-[#969099]">
                      {date(c.publishedAt)}
                    </time>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data && data.total > data.pageSize && (
          <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        )}
      </section>
    </>
  )
}

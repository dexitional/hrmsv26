// The staff member's Inbox, after the new Gmail: folders and labels on the
// left, priority tabs (Critical, Urgent, Important, Regular) over a dense list,
// and a reading view with the message's call to action.
import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import {
  AlertOctagon,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Flag,
  Inbox as InboxIcon,
  Mail,
  MailOpen,
  RefreshCw,
  Search,
  Star,
  Zap,
} from 'lucide-react'
import { cn } from '@hrms/ui'
import { api } from '#/lib/api-client'
import { dateTime } from '#/lib/format'
import { CATEGORY_LABELS, INBOX_CATEGORIES, PRIORITY_LABELS } from '#/lib/inbox'
import type { InboxPriority } from '#/lib/inbox'
import { Button } from '#/components/ui/button'
import { useSave } from '#/components/admin/mutations'
import { EmptyState } from '#/components/admin/page'

const search = z.object({
  folder: z.enum(['inbox', 'unread', 'starred', 'archived']).optional(),
  category: z.string().optional(),
  priority: z.string().optional(),
  id: z.coerce.number().optional(),
})

export const Route = createFileRoute('/portal/inbox')({ validateSearch: search, component: Inbox })

type R = Record<string, any>
type Data = {
  data: Array<R>
  total: number
  page: number
  pageSize: number
  counts: { unread: number; starred: number; inbox: number; archived: number; categories: Record<string, { unread: number; total: number }>; priorities: Record<string, number> }
}

const CATEGORY_DOT: Record<string, string> = {
  LEAVE: 'bg-primary',
  PROMOTION: 'bg-violet-500',
  STUDY: 'bg-indigo-500',
  APPRAISAL: 'bg-secondary-light-foreground',
  DISCIPLINARY: 'bg-rose-600',
  VEHICLE: 'bg-amber-500',
  SUPPORT: 'bg-emerald-500',
  CIRCULAR: 'bg-secondary-strong',
  PROCUREMENT: 'bg-orange-500',
  REMINDER: 'bg-blue-steel',
  GENERAL: 'bg-slate-400',
}

// chip: the label on a message; tab: the active tab; count: the "n new" pill on a tab.
const PRIORITY_STYLE: Record<InboxPriority, { chip: string; tab: string; count: string; icon: typeof Flag }> = {
  CRITICAL: { chip: 'bg-rose-100 text-rose-700 ring-rose-200', tab: 'text-rose-700 border-rose-600', count: 'bg-rose-600 text-white', icon: AlertOctagon },
  URGENT: { chip: 'bg-primary-soft text-primary ring-primary/15', tab: 'text-primary border-primary', count: 'bg-primary-soft text-primary', icon: Zap },
  IMPORTANT: {
    chip: 'bg-secondary-light text-secondary-light-foreground ring-secondary-strong',
    tab: 'text-secondary-light-foreground border-secondary-light-foreground',
    count: 'bg-secondary-light text-secondary-light-foreground',
    icon: Flag,
  },
  REGULAR: { chip: 'bg-slate-100 text-slate-600 ring-slate-200', tab: 'text-primary border-primary', count: 'bg-primary text-primary-foreground', icon: Mail },
}

/** Today: "14:05"; this year: "12 Nov"; earlier: "12/11/2024". */
function when(v: string) {
  const d = new Date(String(v).replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return d.toLocaleDateString('en-GB')
}

function PriorityChip({ priority, className }: { priority: InboxPriority; className?: string }) {
  if (priority === 'REGULAR') return null
  const s = PRIORITY_STYLE[priority]
  return <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.65rem] font-bold tracking-wide uppercase ring-1 ring-inset', s.chip, className)}>{PRIORITY_LABELS[priority]}</span>
}

function Inbox() {
  const s = Route.useSearch()
  const folder = s.folder ?? 'inbox'
  const navigate = useNavigate({ from: Route.fullPath })
  const queryClient = useQueryClient()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const go = (next: Partial<z.infer<typeof search>>) => (setPage(1), navigate({ search: { folder: s.folder, category: s.category, priority: s.priority, ...next } }))
  const params = { folder, category: s.category, priority: s.priority, q: term || undefined, page }
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['portal', 'inbox', params],
    queryFn: () => api.get<Data>('/portal/inbox', params),
    placeholderData: keepPreviousData,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['portal'] })
  const act = useSave(({ id, what, on }: { id: number; what: 'star' | 'archive' | 'read'; on: boolean }) => api.post(`/portal/inbox/${id}/${what}`, { on }), {
    invalidate: ['portal'],
  })
  const readAll = useSave(() => api.post<{ marked: number }>('/portal/inbox/read-all', { category: s.category, priority: s.priority }), {
    invalidate: ['portal'],
    success: (r) => (r.marked ? `${r.marked} marked as read` : 'Nothing unread'),
  })
  const counts = data?.counts
  const folders = [
    { value: 'inbox' as const, label: 'Inbox', icon: InboxIcon, count: counts?.unread },
    { value: 'unread' as const, label: 'Unread', icon: Mail, count: undefined },
    { value: 'starred' as const, label: 'Starred', icon: Star, count: counts?.starred },
    { value: 'archived' as const, label: 'Archived', icon: Archive, count: undefined },
  ]
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <div className="-mx-1 flex min-h-[calc(100vh-7rem)] gap-5 max-lg:flex-col">
      {/* Folders and labels */}
      <aside className="w-full shrink-0 lg:w-56">
        <h1 className="mb-4 flex items-center gap-2 px-2 text-xl font-extrabold tracking-tight text-slate-900">
          <InboxIcon className="size-5 text-primary" /> Inbox
        </h1>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col">
          {folders.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => go({ folder: f.value === 'inbox' ? undefined : f.value, id: undefined })}
              className={cn(
                'flex shrink-0 items-center gap-3 rounded-r-full rounded-l-full px-4 py-2 text-sm transition-colors lg:rounded-l-none',
                folder === f.value && !s.category ? 'bg-primary-soft font-bold text-primary' : 'text-slate-700 hover:bg-slate-100',
              )}
            >
              <f.icon className="size-4" />
              <span className="flex-1 text-left">{f.label}</span>
              {Boolean(f.count) && <span className="font-mono text-xs font-bold">{f.count}</span>}
            </button>
          ))}
        </nav>
        <p className="eyebrow mt-6 mb-2 px-4 max-lg:hidden">Labels</p>
        <nav className="no-scrollbar mt-2 flex gap-1 overflow-x-auto lg:mt-0 lg:flex-col">
          {INBOX_CATEGORIES.map((c) => {
            const n = counts?.categories[c.code]
            if (!n?.total && s.category !== c.code) return null
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => go({ category: s.category === c.code ? undefined : c.code, id: undefined })}
                className={cn(
                  'flex shrink-0 items-center gap-3 rounded-full px-4 py-1.5 text-sm transition-colors lg:rounded-l-none',
                  s.category === c.code ? 'bg-primary-soft font-bold text-primary' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                <span className={cn('size-2.5 rounded-full', CATEGORY_DOT[c.code])} />
                <span className="flex-1 text-left">{c.label}</span>
                {Boolean(n?.unread) && <span className="font-mono text-xs font-bold">{n!.unread}</span>}
              </button>
            )
          })}
        </nav>
      </aside>

      {/* List or message */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-white shadow-xs">
        {s.id ? (
          <Message id={s.id} onBack={() => go({ id: undefined })} onAct={(what, on) => act.mutate({ id: s.id!, what, on })} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2.5">
              <form
                className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-slate-100 px-4 py-2 focus-within:bg-white focus-within:shadow-md focus-within:ring-1 focus-within:ring-slate-200"
                onSubmit={(e) => (e.preventDefault(), setTerm(q.trim()), setPage(1))}
              >
                <Search className="size-4 shrink-0 text-slate-500" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500" />
                {term && (
                  <button type="button" className="text-xs font-semibold text-primary" onClick={() => (setQ(''), setTerm(''))}>
                    Clear
                  </button>
                )}
              </form>
              <Button variant="ghost" size="sm" aria-label="Refresh" onClick={() => (void refetch(), void refresh())}>
                <RefreshCw className={cn(isFetching && 'animate-spin')} />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => readAll.mutate(undefined)} disabled={readAll.isPending || !counts?.unread}>
                <CheckCheck /> <span className="max-sm:hidden">Mark all read</span>
              </Button>
              <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                {data ? `${data.total ? (page - 1) * data.pageSize + 1 : 0}–${Math.min(page * data.pageSize, data.total)} of ${data.total}` : ''}
                <Button variant="ghost" size="sm" aria-label="Newer" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Older" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  <ChevronRight />
                </Button>
              </span>
            </div>

            {/* Priority tabs */}
            <div className="no-scrollbar flex overflow-x-auto border-b">
              {([undefined, 'CRITICAL', 'URGENT', 'IMPORTANT', 'REGULAR'] as Array<InboxPriority | undefined>).map((p) => {
                const active = (s.priority ?? undefined) === p
                const style = p ? PRIORITY_STYLE[p] : PRIORITY_STYLE.REGULAR
                const Icon = p ? style.icon : InboxIcon
                const unread = p ? (counts?.priorities[p] ?? 0) : (counts?.unread ?? 0)
                return (
                  <button
                    key={p ?? 'all'}
                    type="button"
                    onClick={() => go({ priority: p, id: undefined })}
                    className={cn(
                      'flex min-w-36 shrink-0 items-center gap-3 border-b-[3px] px-5 py-3 text-sm transition-colors hover:bg-slate-50',
                      active ? `${style.tab} font-bold` : 'border-transparent text-slate-600',
                    )}
                  >
                    <Icon className="size-4" />
                    {p ? PRIORITY_LABELS[p] : 'All'}
                    {unread > 0 && (
                      <span className={cn('rounded-full px-2 py-0.5 text-[0.65rem] font-bold', style.count)}>
                        {unread} new
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {isLoading ? (
              <ul className="divide-y">
                {Array.from({ length: 8 }, (_, i) => (
                  <li key={i} className="flex animate-pulse gap-4 px-4 py-3.5">
                    <span className="h-3 w-24 rounded bg-slate-100" />
                    <span className="h-3 flex-1 rounded bg-slate-100" />
                  </li>
                ))}
              </ul>
            ) : !data?.data.length ? (
              <div className="py-16">
                <EmptyState icon={folder === 'starred' ? Star : folder === 'archived' ? Archive : Bell} title={term ? 'No messages match your search' : folder === 'inbox' ? 'You’re all caught up' : 'Nothing here'} />
              </div>
            ) : (
              <ul className="divide-y">
                {data.data.map((m) => {
                  const unread = !Number(m.isRead)
                  return (
                    <li
                      key={m.id}
                      onClick={() => go({ id: m.id })}
                      className={cn(
                        'group relative flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm transition hover:z-[1] hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3),0_1px_3px_1px_rgba(60,64,67,.15)]',
                        unread ? 'bg-white' : 'bg-slate-50/70',
                      )}
                    >
                      <button
                        type="button"
                        aria-label={Number(m.starred) ? 'Unstar' : 'Star'}
                        onClick={(e) => (e.stopPropagation(), act.mutate({ id: m.id, what: 'star', on: !Number(m.starred) }))}
                        className="shrink-0 rounded-full p-1 hover:bg-slate-200"
                      >
                        <Star className={cn('size-4', Number(m.starred) ? 'fill-amber-400 text-amber-400' : 'text-slate-400')} />
                      </button>
                      <span className={cn('flex w-36 shrink-0 items-center gap-2 truncate max-md:w-24', unread ? 'font-bold text-slate-900' : 'text-slate-600')}>
                        <span className={cn('size-2 shrink-0 rounded-full', CATEGORY_DOT[m.category] ?? 'bg-slate-400')} />
                        <span className="truncate">{CATEGORY_LABELS[m.category] ?? 'General'}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <PriorityChip priority={m.priority} />
                        <span className="min-w-0 truncate">
                          <span className={cn(unread ? 'font-bold text-slate-900' : 'text-slate-700')}>{m.title || m.action}</span>
                          <span className="text-slate-500"> — {m.snippet}</span>
                        </span>
                      </span>
                      <span className={cn('w-16 shrink-0 text-right text-xs group-hover:invisible', unread ? 'font-bold text-slate-900' : 'text-slate-500')}>{when(m.datetime)}</span>
                      <span className="invisible absolute right-3 flex items-center gap-0.5 bg-inherit group-hover:visible">
                        <button
                          type="button"
                          title={Number(m.archived) ? 'Move to inbox' : 'Archive'}
                          onClick={(e) => (e.stopPropagation(), act.mutate({ id: m.id, what: 'archive', on: !Number(m.archived) }))}
                          className="rounded-full p-1.5 text-slate-600 hover:bg-slate-200"
                        >
                          {Number(m.archived) ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                        </button>
                        <button
                          type="button"
                          title={unread ? 'Mark as read' : 'Mark as unread'}
                          onClick={(e) => (e.stopPropagation(), act.mutate({ id: m.id, what: 'read', on: unread }))}
                          className="rounded-full p-1.5 text-slate-600 hover:bg-slate-200"
                        >
                          {unread ? <MailOpen className="size-4" /> : <Mail className="size-4" />}
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function Message({ id, onBack, onAct }: { id: number; onBack: () => void; onAct: (what: 'star' | 'archive' | 'read', on: boolean) => void }) {
  const queryClient = useQueryClient()
  const { data: m, isLoading } = useQuery({
    queryKey: ['portal', 'inbox-message', id],
    queryFn: async () => {
      const r = await api.get<R>(`/portal/inbox/${id}`)
      if (!Number(r.wasRead)) void queryClient.invalidateQueries({ queryKey: ['portal', 'overview'] })
      return r
    },
  })
  if (isLoading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>
  if (!m) return <div className="p-8"><EmptyState title="Message not found" /></div>
  const internal = m.link && String(m.link).startsWith('/portal')
  return (
    <article className="flex-1">
      <div className="flex items-center gap-1 border-b px-3 py-2">
        <Button variant="ghost" size="sm" aria-label="Back" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <Button variant="ghost" size="sm" title={Number(m.archived) ? 'Move to inbox' : 'Archive'} onClick={() => (onAct('archive', !Number(m.archived)), onBack())}>
          {Number(m.archived) ? <ArchiveRestore /> : <Archive />}
        </Button>
        <Button variant="ghost" size="sm" title="Mark as unread" onClick={() => (onAct('read', false), onBack())}>
          <Mail />
        </Button>
        <Button variant="ghost" size="sm" title={Number(m.starred) ? 'Unstar' : 'Star'} onClick={() => (onAct('star', !Number(m.starred)), void queryClient.invalidateQueries({ queryKey: ['portal', 'inbox-message', id] }))}>
          <Star className={cn(Number(m.starred) && 'fill-amber-400 text-amber-400')} />
        </Button>
      </div>
      <div className="px-6 py-6 sm:px-10">
        <div className="mb-5 flex flex-wrap items-start gap-3">
          <h2 className="min-w-0 flex-1 text-[1.4rem] leading-snug font-normal text-slate-900">{m.title || m.action}</h2>
          <span className="flex items-center gap-1.5">
            <PriorityChip priority={m.priority} className="text-[0.7rem]" />
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              <span className={cn('size-2 rounded-full', CATEGORY_DOT[m.category] ?? 'bg-slate-400')} />
              {CATEGORY_LABELS[m.category] ?? 'General'}
            </span>
          </span>
        </div>
        <div className="mb-6 flex items-center gap-3">
          <span className={cn('flex size-10 items-center justify-center rounded-full text-sm font-bold text-white', CATEGORY_DOT[m.category] ?? 'bg-slate-400', m.category === 'CIRCULAR' && 'text-secondary-light-foreground')}>
            {(CATEGORY_LABELS[m.category] ?? 'G').charAt(0)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-900">
              UCC HRMS <span className="font-normal text-slate-500">· {CATEGORY_LABELS[m.category] ?? 'General'}</span>
            </span>
            <span className="block text-xs text-slate-500">to me</span>
          </span>
          <span className="text-xs text-slate-500">{dateTime(m.datetime)}</span>
        </div>
        <div className="max-w-3xl pl-0 text-[0.95rem] leading-relaxed break-words whitespace-pre-line text-slate-800 sm:pl-[3.25rem]">{m.message}</div>
        {m.link && (
          <div className="mt-8 sm:pl-[3.25rem]">
            {internal ? (
              <Link to={m.link} className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-primary/90">
                {m.linkLabel || 'Open'} <ArrowRight className="size-4" />
              </Link>
            ) : (
              <a href={m.link} className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-primary/90">
                {m.linkLabel || 'Open'} <ArrowRight className="size-4" />
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  )
}

// The staff portal: Staff, Support and Management services, in the same
// frame as the admin. Management appears for heads of units and approvers.
import { useState } from 'react'
import { Link, Outlet, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Car, Inbox, ArrowLeftRight, Banknote, Bell, BookOpenCheck, CalendarDays, ChevronsUpDown, ClipboardCheck, FileStack, FileUser, FolderOpen, Gavel, GraduationCap, HeartHandshake, LayoutDashboard, LayoutGrid, LogOut, Megaphone, Receipt, ShoppingCart, Target, TrendingUp, UserRound, Users, Wifi, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@hrms/ui'
import { getPortalSession } from '#/server/portal-session'
import { api, errorMessage } from '#/lib/api-client'
import type { Page } from '#/lib/api-client'
import { relative } from '#/lib/format'
import { GROUP_LABELS } from '#/lib/labels'
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '#/components/ui/dropdown'
import { Popover, PopoverContent, PopoverTrigger } from '#/components/ui/popover'
import { Avatar } from '#/components/admin/page'
import { AppShell, IdentityPill } from '#/components/shell/app-shell'
import type { ShellNavGroup } from '#/components/shell/app-shell'
import { PORTAL_SESSION_KEY, PORTAL_SESSION_STALE_MS } from '#/components/portal/session'

export const Route = createFileRoute('/portal')({
  beforeLoad: async ({ context, location }) => {
    const staff = await context.queryClient.ensureQueryData({
      queryKey: PORTAL_SESSION_KEY,
      queryFn: () => getPortalSession(),
      staleTime: PORTAL_SESSION_STALE_MS,
    })
    if (!staff) {
      context.queryClient.removeQueries({ queryKey: PORTAL_SESSION_KEY })
      throw redirect({ to: '/portal/login', search: { next: location.href } })
    }
    return { staff }
  },
  head: () => ({ meta: [{ title: 'Staff portal · UCC HRMS' }, { name: 'robots', content: 'noindex' }] }),
  component: PortalLayout,
})

function PortalLayout() {
  const { staff } = Route.useRouteContext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const overview = useQuery({
    queryKey: ['portal', 'overview'],
    queryFn: () => api.get<Record<string, any>>('/portal/overview'),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
  const unread = Number(overview.data?.unread ?? 0)
  const approvals = Number(overview.data?.approvals ?? 0)
  const newCirculars = (overview.data?.circulars ?? []).filter((c: Record<string, any>) => !c.isRead).length

  const logout = async () => {
    await api.post('/portal/auth/logout')
    queryClient.clear()
    await navigate({ to: '/portal/login' })
  }
  // An administrator's switched access: back to their own admin session.
  const switchBack = async () => {
    try {
      const r = await api.post<{ to: string }>('/portal/auth/switch-back')
      queryClient.clear()
      window.location.assign(r.to)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  const toAdmin = async () => {
    try {
      await api.post('/portal/auth/to-admin')
      window.location.assign('/admin')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const groups: Array<ShellNavGroup> = [
    {
      heading: 'Staff services',
      items: [
        { to: '/portal', label: 'Overview', icon: LayoutDashboard, exact: true },
        { to: '/portal/inbox', label: 'Inbox', icon: Inbox, badge: unread },
        { to: '/portal/profile', label: 'HR Profile', icon: UserRound },
        { to: '/portal/leave', label: 'Leave', icon: CalendarDays },
        { to: '/portal/appraisal', label: 'Appraisal', icon: ClipboardCheck },
        { to: '/portal/promotion', label: 'Promotion', icon: TrendingUp },
        { to: '/portal/study', label: 'Study leave', icon: BookOpenCheck },
        { to: '/portal/circulars', label: 'Circulars', icon: Megaphone, badge: newCirculars },
        { to: '/portal/disciplinary', label: 'Disciplinary', icon: Gavel },
        { to: '/portal/vehicles', label: 'Vehicles', icon: Car },
        // Application forms, added one at a time.
        { label: 'Forms', icon: FolderOpen, children: [
            { to: '/portal/forms/accommodation', label: 'Accommodation' },
            { to: '/portal/forms/nominations', label: 'Award nomination' },
          ], emptyText: 'Application forms will appear here.' },
      ],
    },
    {
      heading: 'Finance services',
      items: [
        { to: '/portal/payslips', label: 'Payslips', icon: Banknote },
        { to: '/portal/tax', label: 'GRA ETD', icon: Receipt },
      ],
    },
    {
      heading: 'Tools & Support',
      items: [
        { to: '/portal/cv', label: 'CV Writer', icon: FileUser },
        { to: '/portal/support/counselling', label: 'Counselling', icon: HeartHandshake },
        { to: '/portal/support/eduroam', label: 'Eduroam & Wi-Fi', icon: Wifi },
        { to: '/portal/support/it', label: 'Helpdesk & Support', icon: Wrench },
      ],
    },
    ...(staff.isManager
      ? [
          {
            heading: 'Management services',
            items: [
              { to: '/portal/manage/staff', label: 'Staff manager', icon: Users },
              { to: '/portal/manage/leave', label: 'Leave manager', icon: CalendarDays, badge: approvals },
              { to: '/portal/manage/appraisals', label: 'Appraisal manager', icon: ClipboardCheck },
              { to: '/portal/manage/promotions', label: 'Promotion manager', icon: FileStack },
              { to: '/portal/manage/study', label: 'Study leave manager', icon: BookOpenCheck },
              { to: '/portal/manage/advisers', label: 'Academic Advisor manager', icon: GraduationCap },
              { to: '/portal/manage/plans', label: 'Operational Plan manager', icon: Target },
              { to: '/portal/manage/procurement', label: 'Procurement manager', icon: ShoppingCart },
            ],
          },
        ]
      : staff.procures.length
        ? [{ heading: 'Management services', items: [{ to: '/portal/manage/procurement', label: 'Procurement manager', icon: ShoppingCart }] }]
        : []),
  ]

  return (
    <AppShell
      home="/portal"
      title="UCC Staff Portal"
      subtitle="Directorate of Human Resource"
      identity={
        <IdentityPill
          avatar={<Avatar name={staff.fullName} staffNo={staff.staffNo} className="size-7" />}
          name={staff.fullName}
          detail={staff.headTitle ?? `${staff.staffGroup ? (GROUP_LABELS[staff.staffGroup] ?? staff.staffGroup) : 'Staff'} · ${staff.staffNo}`}
        />
      }
      groups={groups}
      topRight={<NotificationsBell unread={unread} />}
      footer={
        <Dropdown>
          <DropdownTrigger className="flex w-full items-center gap-2.5 rounded-full p-2 text-left hover:bg-white/70 data-[state=open]:bg-white/70">
            <Avatar name={staff.fullName} staffNo={staff.staffNo} className="size-7" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{staff.uccMail ?? `Staff ${staff.staffNo}`}</span>
            <ChevronsUpDown className="size-4 text-slate-400" />
          </DropdownTrigger>
          <DropdownContent align="start" side="top" className="w-56">
            <DropdownItem onSelect={() => navigate({ to: '/portal/profile' })}>
              <UserRound /> HR Profile
            </DropdownItem>
            {staff.switchedBy && (
              <DropdownItem onSelect={() => void switchBack()}>
                <ArrowLeftRight /> Switch back to admin
              </DropdownItem>
            )}
            {staff.adminRole && !staff.switchedBy && (
              <DropdownItem onSelect={() => void toAdmin()}>
                <LayoutGrid /> Switch to HRMS admin
              </DropdownItem>
            )}
            <DropdownSeparator />
            <DropdownItem danger onSelect={() => void (staff.switchedBy ? switchBack() : logout())}>
              <LogOut /> {staff.switchedBy ? 'End switched access' : 'Sign out'}
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      }
    >
      {staff.switchedBy && (
        <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ArrowLeftRight className="size-4 shrink-0" />
          <p className="min-w-0 flex-1">
            <b>Switched access.</b> You ({staff.switchedBy.name}) are using the staff portal as <b>{staff.fullName}</b> ({staff.staffNo}). What you do here is done on their behalf.
          </p>
          <button type="button" onClick={() => void switchBack()} className="shrink-0 rounded-full bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800">
            Switch back to admin
          </button>
        </div>
      )}
      <Outlet />
    </AppShell>
  )
}

function NotificationsBell({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const list = useQuery({
    queryKey: ['portal', 'notifications', 'bell'],
    queryFn: () => api.get<Page<Record<string, any>>>('/portal/notifications', { pageSize: 8 }),
    enabled: open,
  })
  const readAll = async () => {
    await api.post('/portal/notifications/read', {})
    await queryClient.invalidateQueries({ queryKey: ['portal'] })
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative flex size-9 items-center justify-center rounded-full border bg-white text-slate-600 shadow-xs hover:text-primary"
          aria-label={`Notifications (${unread} unread)`}
        >
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-destructive px-1 text-[0.6rem] font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="text-sm font-bold text-slate-900">Notifications</p>
            <p className="text-xs text-muted-foreground">{unread ? `${unread} unread` : 'All read'}</p>
          </div>
          {unread > 0 && (
            <button type="button" onClick={() => void readAll()} className="text-xs font-semibold text-primary hover:underline">
              Mark all read
            </button>
          )}
        </div>
        <ul className="max-h-96 overflow-y-auto p-1.5">
          {list.data?.data.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing yet.</li>}
          {list.data?.data.map((n) => (
            <li key={n.id}>
              <Link to="/portal/inbox" search={{ id: n.id }} onClick={() => setOpen(false)} className={cn('block rounded-lg px-3 py-2 hover:bg-slate-50', !n.isRead && 'bg-primary-soft/60')}>
                <p className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-slate-800">{n.title || n.action}</span>
                  <span className="shrink-0 text-muted-foreground">{relative(n.datetime)}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.message}</p>
              </Link>
            </li>
          ))}
        </ul>
        <div className="border-t p-2 text-center">
          <Link to="/portal/inbox" onClick={() => setOpen(false)} className="text-xs font-semibold text-primary hover:underline">
            Open the inbox
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  )
}

// The old notifications list now lives in the Inbox.
import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/portal/notifications')({
  beforeLoad: () => {
    throw redirect({ to: '/portal/inbox' })
  },
})

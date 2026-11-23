// Staff portal Inbox: priorities and categories shared by the server and the UI.

export const INBOX_PRIORITIES = ['CRITICAL', 'URGENT', 'IMPORTANT', 'REGULAR'] as const
export type InboxPriority = (typeof INBOX_PRIORITIES)[number]

export const PRIORITY_LABELS: Record<InboxPriority, string> = {
  CRITICAL: 'Critical',
  URGENT: 'Urgent',
  IMPORTANT: 'Important',
  REGULAR: 'Regular',
}

export const INBOX_CATEGORIES = [
  { code: 'LEAVE', label: 'Leave' },
  { code: 'PROMOTION', label: 'Promotion' },
  { code: 'STUDY', label: 'Study leave' },
  { code: 'APPRAISAL', label: 'Appraisal' },
  { code: 'DISCIPLINARY', label: 'Disciplinary' },
  { code: 'VEHICLE', label: 'Vehicles' },
  { code: 'SUPPORT', label: 'Helpdesk & Support' },
  { code: 'CIRCULAR', label: 'Circulars' },
  { code: 'PROCUREMENT', label: 'Procurement' },
  { code: 'REMINDER', label: 'Reminders' },
  { code: 'GENERAL', label: 'General' },
] as const
export type InboxCategory = (typeof INBOX_CATEGORIES)[number]['code']

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(INBOX_CATEGORIES.map((c) => [c.code, c.label]))

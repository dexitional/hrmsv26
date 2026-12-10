// Admin on/off switches for the automatic SMS and email messages
// (hrms_notification_settings). notify() drops a channel that is switched off
// for its kind. Kinds not listed here (sign-in codes, recovery alerts,
// circulars, support replies, tests) are never affected.
import { exec, rows } from './db'

export type Channel = 'sms' | 'email'

export const AUTOMATIC_MESSAGES = [
  {
    kind: 'leave_reminder',
    label: 'Leave ending reminder',
    when: 'Daily — granted leave ends within 3 days',
    channels: ['sms', 'email'],
  },
  {
    kind: 'leave_ended',
    label: 'Leave ended',
    when: 'Daily — granted leave ended in the last 7 days',
    channels: ['sms', 'email'],
  },
  { kind: 'birthday', label: 'Birthday wishes', when: 'Daily — staff celebrating today', channels: ['sms', 'email'] },
  {
    kind: 'nss_thanks',
    label: 'National service thank-you',
    when: '1 November — personnel completing service',
    channels: ['sms'],
  },
  { kind: 'transfer', label: 'Transfer effected', when: 'When a transfer takes effect', channels: ['sms', 'email'] },
  {
    kind: 'disciplinary',
    label: 'Disciplinary action',
    when: 'When a disciplinary record is added',
    channels: ['sms', 'email'],
  },
] as const satisfies ReadonlyArray<{ kind: string; label: string; when: string; channels: ReadonlyArray<Channel> }>

export type AutomaticKind = (typeof AUTOMATIC_MESSAGES)[number]['kind']
export const AUTOMATIC_KINDS = AUTOMATIC_MESSAGES.map((m) => m.kind) as Array<AutomaticKind>
const isAutomatic = (kind: string): kind is AutomaticKind => (AUTOMATIC_KINDS as Array<string>).includes(kind)

type Switches = Record<string, { sms: boolean; email: boolean }>

// Cached briefly so a daily run of hundreds of messages reads the table once;
// other workers (PM2 cluster) see a change within CACHE_MS.
const CACHE_MS = 30_000
const globalSettings = globalThis as typeof globalThis & { __hrmsNotifySwitches?: { at: number; value: Switches } }

export async function notificationSwitches(fresh = false): Promise<Switches> {
  const cached = globalSettings.__hrmsNotifySwitches
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value
  const value: Switches = Object.fromEntries(AUTOMATIC_KINDS.map((k) => [k, { sms: true, email: true }]))
  // Before migration 0070 is applied every message stays on.
  const saved = await rows<{ kind: string; sms: number; email: number }>(
    'SELECT kind, sms, email FROM hrms_notification_settings',
  ).catch((err) => {
    if ((err as { code?: string }).code === 'ER_NO_SUCH_TABLE') return []
    throw err
  })
  for (const r of saved) {
    if (isAutomatic(r.kind)) value[r.kind] = { sms: Boolean(Number(r.sms)), email: Boolean(Number(r.email)) }
  }
  globalSettings.__hrmsNotifySwitches = { at: Date.now(), value }
  return value
}

/** False only when an admin has switched this channel off for this kind of message. */
export async function channelEnabled(kind: string, channel: Channel): Promise<boolean> {
  if (!isAutomatic(kind)) return true
  return (await notificationSwitches())[kind]?.[channel] ?? true
}

export async function saveNotificationSwitches(
  changes: Array<{ kind: AutomaticKind; sms: boolean; email: boolean }>,
  userId: number | null,
) {
  for (const c of changes) {
    await exec(
      `INSERT INTO hrms_notification_settings (kind, sms, email, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE sms = VALUES(sms), email = VALUES(email), updated_by = VALUES(updated_by)`,
      [c.kind, c.sms ? 1 : 0, c.email ? 1 : 0, userId],
    )
  }
  return notificationSwitches(true)
}

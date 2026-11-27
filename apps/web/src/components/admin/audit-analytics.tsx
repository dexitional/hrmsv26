import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, LogIn, ShieldAlert, UserMinus } from 'lucide-react'
import type { AuditAnalytics } from '#/lib/audit'
import { LOGIN_METHODS } from '#/lib/audit'
import { dateTime, num } from '#/lib/format'
import { SERIES } from './charts'

const tooltipStyle = { borderRadius: 12, border: '1px solid var(--border)', fontSize: 12 }
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function AuditCharts({
  data,
  onStaff,
  activityOnly,
}: {
  data: AuditAnalytics
  onStaff: (staffNo: number) => void
  activityOnly: boolean
}) {
  const metrics = [
    { label: 'Recorded events', value: data.totals.events, icon: Activity, hint: 'Within the selected filters' },
    {
      label: 'Successful logins',
      value: data.totals.successful,
      icon: LogIn,
      hint: `${num(data.totals.staff)} distinct staff · switches excluded`,
    },
    {
      label: 'Failed logins',
      value: data.totals.failed,
      icon: ShieldAlert,
      hint: 'Unsuccessful authentication attempts',
    },
    {
      label: 'End-of-service changes',
      value: data.totals.exits,
      icon: UserMinus,
      hint: 'Saved changes and corrections',
    },
  ]
  const maximum = Math.max(1, ...data.hours.map((h) => h.count))
  const attempts = data.methods.reduce((sum, row) => sum + Number(row.count), 0)
  return (
    <div className="mb-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-2xl border bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-muted-foreground">{metric.label}</p>
              <metric.icon className="size-4 text-primary/60" />
            </div>
            <p className="mt-3 text-3xl font-extrabold tabular-nums text-primary">{num(metric.value)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{metric.hint}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border bg-white p-5 xl:col-span-2">
          <h2 className="text-sm font-bold text-primary">
            {activityOnly ? 'Activity over time' : 'Login activity over time'}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">Daily totals across the selected date range.</p>
          <div
            className="mt-5 h-64"
            role="img"
            aria-label={`${data.totals.events} events, ${data.totals.successful} successful and ${data.totals.failed} failed logins in the selected period`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.daily} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="day"
                  tickFormatter={(v: string) => v.slice(5)}
                  minTickGap={32}
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                {activityOnly ? (
                  <Area
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="events"
                    name="Events"
                    stroke="var(--primary)"
                    fill="var(--primary-soft)"
                    strokeWidth={2}
                  />
                ) : (
                  <>
                    <Area
                      isAnimationActive={false}
                      type="monotone"
                      dataKey="successful"
                      name="Successful"
                      stroke="var(--primary)"
                      fill="var(--primary-soft)"
                      strokeWidth={2}
                    />
                    <Area
                      isAnimationActive={false}
                      type="monotone"
                      dataKey="failed"
                      name="Failed"
                      stroke="var(--destructive)"
                      fill="var(--secondary)"
                      strokeWidth={2}
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {!activityOnly && (
            <div className="mt-3 flex gap-5 text-xs text-muted-foreground">
              <span className="text-primary">● Successful</span>
              <span className="text-destructive">● Failed</span>
            </div>
          )}
        </section>
        <section className="min-w-0 rounded-2xl border bg-white p-5">
          <h2 className="text-sm font-bold text-primary">Login methods</h2>
          <p className="mt-1 text-xs text-muted-foreground">{num(attempts)} attempts · access switches excluded</p>
          {attempts ? (
            <>
              <div
                className="h-48"
                role="img"
                aria-label={data.methods.map((m) => `${LOGIN_METHODS[m.method] ?? m.method}: ${m.count}`).join(', ')}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      isAnimationActive={false}
                      data={data.methods.map((m) => ({ ...m, name: LOGIN_METHODS[m.method] ?? m.method }))}
                      dataKey="count"
                      nameKey="name"
                      innerRadius="58%"
                      outerRadius="82%"
                      paddingAngle={3}
                    >
                      {data.methods.map((m, i) => (
                        <Cell key={m.method} fill={SERIES[i % SERIES.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2">
                {data.methods.map((m, i) => (
                  <li key={m.method} className="flex items-center gap-2 text-xs">
                    <span className="size-2 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
                    <span className="flex-1">{LOGIN_METHODS[m.method] ?? m.method}</span>
                    <b className="tabular-nums">{num(m.count)}</b>
                    <span className="w-10 text-right text-muted-foreground">
                      {Math.round((m.count / attempts) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">
              No login attempts in this selection.
            </p>
          )}
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="min-w-0 rounded-2xl border bg-white p-5 xl:col-span-2">
          <h2 className="text-sm font-bold text-primary">When people sign in</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Attempts by weekday and hour · server time. Hover or focus a cell for totals.
          </p>
          <div className="mt-5 overflow-x-auto pb-2">
            <div
              className="grid min-w-[510px] gap-1"
              style={{ gridTemplateColumns: '32px repeat(24, minmax(0, 1fr))' }}
            >
              <span />
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} className="text-center text-[9px] text-muted-foreground">
                  {hour % 3 === 0 ? String(hour).padStart(2, '0') : ''}
                </span>
              ))}
              {weekdays.map((day, weekday) => (
                <HeatRow key={day} day={day} weekday={weekday} data={data.hours} maximum={maximum} />
              ))}
            </div>
          </div>
          <p className="mt-3 text-right text-[10px] text-muted-foreground">
            Lighter: fewer attempts · Darker: more attempts
          </p>
        </section>
        <section className="min-w-0 rounded-2xl border bg-white p-5">
          <h2 className="text-sm font-bold text-primary">Staff login activity</h2>
          <p className="mt-1 text-xs text-muted-foreground">Most sign-ins · select a person to view their logs</p>
          <div className="mt-3 divide-y">
            {data.people.length ? (
              data.people.map((person) => (
                <button
                  type="button"
                  key={person.staffNo}
                  onClick={() => onStaff(person.staffNo)}
                  className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-primary-soft"
                  title={`Last login: ${dateTime(person.lastLogin)}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-primary">
                      {person.fullName || `Staff ${person.staffNo}`}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">{person.staffNo}</span>
                  </span>
                  <span className="rounded-full bg-primary-soft px-2 py-1 text-xs font-bold tabular-nums text-primary">
                    {num(person.count)}
                  </span>
                </button>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">No staff logins in this selection.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function HeatRow({
  day,
  weekday,
  data,
  maximum,
}: {
  day: string
  weekday: number
  data: AuditAnalytics['hours']
  maximum: number
}) {
  return (
    <>
      <span className="self-center text-[10px] text-muted-foreground">{day}</span>
      {Array.from({ length: 24 }, (_, hour) => {
        const count = Number(data.find((v) => v.weekday === weekday && v.hour === hour)?.count ?? 0)
        const label = `${day} ${String(hour).padStart(2, '0')}:00 — ${num(count)} login attempts`
        return (
          <span
            key={hour}
            tabIndex={0}
            role="img"
            aria-label={label}
            title={label}
            className="h-5 rounded-sm border border-primary/5 outline-offset-2 focus:outline-2 focus:outline-primary"
            style={{ background: count ? `rgb(23 37 84 / ${0.18 + (count / maximum) * 0.82})` : 'var(--accent)' }}
          />
        )
      })}
    </>
  )
}

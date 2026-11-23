// Building blocks of a promotion application laid out as a profile: section
// headings with a rule, white surfaces, clamped rich text with "Read more".
// Used by Admin → Appointment & Promotion and the staff portal's own view.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Award } from 'lucide-react'
import { cn } from '@hrms/ui'

export function SectionHeading({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-4 flex scroll-mt-6 items-baseline gap-3 text-lg font-extrabold tracking-tight text-primary">
      {children}
      <span className="rule flex-1" />
      {aside}
    </h2>
  )
}

export function Surface({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl border border-border bg-white', className)}>{children}</div>
}

/** Rich text from the staff portal, clamped with a "Read more" toggle when long. */
export function Rich({ html, clampAt = 1200 }: { html: string | null | undefined; clampAt?: number }) {
  const [open, setOpen] = useState(false)
  if (!html) return <p className="text-sm text-muted-foreground">Not provided.</p>
  const long = html.length > clampAt
  return (
    <div>
      <div className={cn('relative', long && !open && 'max-h-72 overflow-hidden')}>
        <div className="report-content overflow-x-auto [&_table]:w-full [&_td]:py-1 [&_td]:pr-3 [&_td]:align-top" dangerouslySetInnerHTML={{ __html: html }} />
        {long && !open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" />}
      </div>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
          {open ? 'Show less' : 'Read more'} <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
        </button>
      )}
    </div>
  )
}

export function SubHeading({ icon: Icon, children }: { icon: typeof Award; children: ReactNode }) {
  return (
    <h3 className="eyebrow mb-3 flex items-center gap-2 text-muted-foreground">
      <Icon className="size-3.5 text-secondary-foreground" /> {children}
    </h3>
  )
}


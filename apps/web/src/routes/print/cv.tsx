// The staff member's CV from the CV Writer, laid out in the approved standard
// format for the chosen category: the format's sections, in its order and
// numbering. Five designs (lib/cv.ts, CV_TEMPLATES) change only the
// presentation. A CV, not an HR document, so it has no letterhead.
//   ?template=  preview another design without changing the saved choice.
import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errorMessage } from '#/lib/api-client'
import { date } from '#/lib/format'
import { CV_ORDER, CV_TEMPLATES, CV_TEMPLATE_INFO, PAPER_PARTS, PUBLICATION_PARTS, WEB_PARTS, ageOn, isBlankHtml, sectionQualifier, sectionTitle } from '#/lib/cv'
import type { CvData, CvFormat, CvSectionKey, CvTemplate } from '#/lib/cv'
import { PrintPage } from '#/components/print/sheet'

export const Route = createFileRoute('/print/cv')({
  validateSearch: z.object({ template: z.enum(CV_TEMPLATES).optional() }),
  head: () => ({ meta: [{ title: 'Curriculum vitae · UCC HRMS' }] }),
  component: PrintCv,
})

type CvResponse = { saved: { format: CvFormat; data: CvData; savedAt: string } | null }

function PrintCv() {
  const { template: preview } = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['print', 'cv'], queryFn: () => api.get<CvResponse>('/portal/cv'), refetchOnWindowFocus: false })
  const cv = data?.saved
  const saved = cv?.data.template ?? 'official'
  const template = preview ?? saved
  const [busy, setBusy] = useState(false)

  const keep = async () => {
    if (!cv) return
    setBusy(true)
    try {
      await api.put('/portal/cv', { format: cv.format, data: { ...cv.data, template } })
      await queryClient.invalidateQueries({ queryKey: ['print', 'cv'] })
      await queryClient.invalidateQueries({ queryKey: ['portal', 'cv'] })
      toast.success(`${CV_TEMPLATE_INFO[template].name} is now your CV design.`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PrintPage
      bare
      title="Curriculum Vitae"
      loading={isLoading}
      error={error ? errorMessage(error) : data && !cv ? 'You have not saved a CV yet. Write it in the CV Writer first.' : null}
      backTo="/portal/cv"
      toolbar={
        cv && (
          <div className="rounded-2xl border bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-1 text-xs font-semibold text-slate-500">Design</span>
              {CV_TEMPLATES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => void navigate({ to: '/print/cv', search: t === saved ? {} : { template: t }, replace: true })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    t === template ? 'border-primary bg-primary text-white' : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span className="size-2.5 rounded-full ring-1 ring-white/60" style={{ background: CV_TEMPLATE_INFO[t].accent }} />
                  {CV_TEMPLATE_INFO[t].name}
                  {t === saved && <Check className="size-3" />}
                </button>
              ))}
              {template !== saved && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void keep()}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />} Use this design
                </button>
              )}
            </div>
            <p className="mt-2 px-1 text-xs text-muted-foreground">{CV_TEMPLATE_INFO[template].description}</p>
          </div>
        )
      }
    >
      {cv && <CvSheet format={cv.format} d={cv.data} template={template} />}
    </PrintPage>
  )
}

// ---------------------------------------------------------------- Themes

type Theme = {
  id: CvTemplate
  accent: string
  /** How dated entries are set out. */
  list: 'ruled' | 'open' | 'entries' | 'timeline'
  /** Section 1 as label/value rows, or a two-column grid. */
  personal: 'rows' | 'grid'
  muted: string
}

const THEMES: Record<CvTemplate, Theme> = {
  official: { id: 'official', accent: '#000', list: 'ruled', personal: 'rows', muted: '#000' },
  executive: { id: 'executive', accent: CV_TEMPLATE_INFO.executive.accent, list: 'open', personal: 'grid', muted: '#4b5563' },
  academic: { id: 'academic', accent: CV_TEMPLATE_INFO.academic.accent, list: 'entries', personal: 'rows', muted: '#4b5563' },
  modern: { id: 'modern', accent: CV_TEMPLATE_INFO.modern.accent, list: 'open', personal: 'grid', muted: '#4b5563' },
  timeline: { id: 'timeline', accent: CV_TEMPLATE_INFO.timeline.accent, list: 'timeline', personal: 'grid', muted: '#4b5563' },
}

/** Colour prints as shown (headers, tints) rather than being dropped by the browser. */
const EXACT: React.CSSProperties = { printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }

function CvSheet({ format, d, template }: { format: CvFormat; d: CvData; template: CvTemplate }) {
  const theme = THEMES[template]
  return (
    <div className="text-[10.5pt] leading-snug" style={EXACT}>
      <CvHeader d={d} theme={theme} />
      {CV_ORDER[format].map((k, i) => (
        <section key={k} className={theme.id === 'official' ? 'mt-4' : 'mt-5'}>
          <Heading n={i + 1} title={sectionTitle(k, format)} qualifier={sectionQualifier(k, format)} theme={theme} />
          <div className={theme.id === 'official' ? 'pl-[6mm]' : theme.id === 'modern' ? 'pl-[9.5mm]' : ''}>
            <SectionContent k={k} d={d} format={format} theme={theme} />
          </div>
        </section>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Header

/** The current post, for the designs that show it under the name. */
function headline(d: CvData) {
  const now = d.employment.find((e) => e.rank || e.position)
  return {
    role: [now?.rank, now?.position].filter(Boolean).join(' · '),
    place: now?.employer ?? '',
    contacts: [d.personal.institutionalEmail || d.personal.otherEmail, d.personal.phones].filter(Boolean) as Array<string>,
  }
}

function CvHeader({ d, theme }: { d: CvData; theme: Theme }) {
  const name = d.personal.name || '—'
  const h = headline(d)
  switch (theme.id) {
    case 'official':
      return (
        <header className="mb-5 border-b-2 border-black pb-3 text-center">
          <h1 className="text-[15pt] font-bold tracking-[0.2em] uppercase">Curriculum Vitae</h1>
          <p className="mt-1 text-[12.5pt] font-bold">{name}</p>
        </header>
      )
    case 'executive':
      return (
        <header className="mb-6 px-[8mm] py-[7mm] text-white" style={{ background: theme.accent }}>
          <p className="text-[8.5pt] tracking-[0.3em] uppercase opacity-75">Curriculum Vitae</p>
          <h1 className="mt-1 text-[21pt] leading-tight font-bold">{name}</h1>
          {h.role && <p className="mt-1 text-[11pt] font-bold opacity-95">{h.role}</p>}
          {h.place && <p className="text-[10pt] opacity-85">{h.place}</p>}
          {h.contacts.length > 0 && <p className="mt-2.5 border-t border-white/25 pt-2 text-[9.5pt] opacity-90">{h.contacts.join('   ·   ')}</p>}
        </header>
      )
    case 'academic':
      return (
        <header className="mb-5 text-center">
          <h1 className="text-[19pt] font-bold tracking-[0.08em] uppercase">{name}</h1>
          <p className="mt-0.5 text-[10.5pt] italic">Curriculum Vitae</p>
          {(h.role || h.contacts.length > 0) && <p className="mt-1.5 text-[9.5pt]">{[h.role, ...h.contacts].filter(Boolean).join('  ·  ')}</p>}
          <div className="rule-double mt-3" />
        </header>
      )
    case 'modern':
      return (
        <header className="mb-6">
          <div className="flex items-end justify-between gap-6 pb-3">
            <div className="min-w-0">
              <p className="text-[8.5pt] font-bold tracking-[0.25em] uppercase" style={{ color: theme.accent }}>
                Curriculum Vitae
              </p>
              <h1 className="mt-1 text-[22pt] leading-none font-bold">{name}</h1>
              {h.role && (
                <p className="mt-1.5 text-[11pt] font-bold" style={{ color: theme.accent }}>
                  {h.role}
                </p>
              )}
            </div>
            <div className="shrink-0 text-right text-[9.5pt] leading-relaxed">
              {h.place && <p className="max-w-[70mm]">{h.place}</p>}
              {h.contacts.map((c) => (
                <p key={c}>{c}</p>
              ))}
            </div>
          </div>
          <div className="flex h-[3px]">
            <div className="w-[30mm]" style={{ background: theme.accent }} />
            <div className="flex-1 bg-[#d4d4d8]" />
          </div>
        </header>
      )
    case 'timeline':
      return (
        <header className="mb-6 border-l-[5px] py-1 pl-[5mm]" style={{ borderColor: theme.accent }}>
          <h1 className="text-[20pt] leading-tight font-bold">{name}</h1>
          {h.role && (
            <p className="text-[11pt] font-bold" style={{ color: theme.accent }}>
              {h.role}
            </p>
          )}
          {h.place && <p className="text-[10pt]">{h.place}</p>}
          {h.contacts.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5 text-[9pt]">
              {h.contacts.map((c) => (
                <span key={c} className="rounded-full border px-2 py-0.5" style={{ borderColor: `${theme.accent}55` }}>
                  {c}
                </span>
              ))}
            </p>
          )}
        </header>
      )
  }
}

// ---------------------------------------------------------------- Headings

function Heading({ n, title, qualifier, theme }: { n: number; title: string; qualifier?: string; theme: Theme }) {
  const q = qualifier && (
    <span className="ml-1.5 text-[9.5pt] font-normal tracking-normal normal-case italic" style={{ color: theme.muted }}>
      ({qualifier})
    </span>
  )
  switch (theme.id) {
    case 'official':
      return (
        <h2 className="mb-1.5 text-[11pt] font-bold">
          {n}. {title}
          {qualifier && <span className="ml-1 font-normal italic">({qualifier})</span>}
        </h2>
      )
    case 'executive':
      return (
        <h2 className="mb-2 border-b-[1.5px] pb-1 text-[10.5pt] font-bold tracking-[0.06em] uppercase" style={{ color: theme.accent, borderColor: theme.accent }}>
          {n}. {title}
          {q}
        </h2>
      )
    case 'academic':
      return (
        <h2 className="mb-2 border-b border-black pb-0.5 text-[10.5pt] font-bold tracking-[0.12em] uppercase">
          {n}. {title}
          {q}
        </h2>
      )
    case 'modern':
      return (
        <h2 className="mb-2 flex items-start gap-[3mm] text-[11.5pt] font-bold">
          <span className="flex h-[6.5mm] w-[6.5mm] shrink-0 items-center justify-center text-[9.5pt] text-white" style={{ background: theme.accent }}>
            {String(n).padStart(2, '0')}
          </span>
          <span className="pt-[0.6mm]">
            {title}
            {q}
          </span>
        </h2>
      )
    case 'timeline':
      return (
        <h2 className="mb-2.5 flex items-center gap-[2.5mm] text-[11.5pt] font-bold" style={{ color: theme.accent }}>
          <span className="flex h-[6.5mm] w-[6.5mm] shrink-0 items-center justify-center rounded-full border-[1.5px] text-[9pt]" style={{ borderColor: theme.accent }}>
            {n}
          </span>
          <span>
            {title}
            {q}
          </span>
        </h2>
      )
  }
}

// ---------------------------------------------------------------- Dated entries

type Entry = { when: string; title: string; sub?: string; detail?: string }
type Spec<T> = { head: Array<string>; widths: Array<string>; cells: (r: T) => Array<React.ReactNode>; entry: (r: T) => Entry }

const join = (...xs: Array<string | undefined>) => xs.filter(Boolean).join(' · ')

/** A list of dated entries, set out the theme's way; empty → "None." */
function EntryList<T>({ rows, spec, theme }: { rows: Array<T>; spec: Spec<T>; theme: Theme }) {
  if (!rows.length) return <None theme={theme} />
  if (theme.list === 'ruled' || theme.list === 'open') {
    const ruled = theme.list === 'ruled'
    return (
      <table className="text-[10pt]">
        <thead>
          <tr>
            {spec.head.map((h, i) => (
              <th
                key={h}
                className={ruled ? 'cell bg-[#ededed] text-left font-bold' : 'border-b-[1.5px] px-2 py-1.5 text-left text-[8.5pt] font-bold tracking-[0.05em] uppercase'}
                style={{ width: spec.widths[i], ...(ruled ? {} : { color: theme.accent, borderColor: theme.accent, background: `${theme.accent}0d` }) }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="print-avoid-break">
              {spec.cells(r).map((c, j) => (
                <td key={j} className={ruled ? 'cell align-top' : 'border-b border-[#e5e7eb] px-2 py-1.5 align-top'}>
                  {c || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  const entries = rows.map(spec.entry)
  if (theme.list === 'entries') {
    return (
      <div className="space-y-1.5">
        {entries.map((e, i) => (
          <div key={i} className="print-avoid-break grid grid-cols-[30mm_minmax(0,1fr)] gap-x-[4mm]">
            <p className="text-[10pt]">{e.when || '—'}</p>
            <div>
              <p className="font-bold">{e.title || '—'}</p>
              {e.sub && <p className="italic">{e.sub}</p>}
              {e.detail && <p className="mt-0.5 text-[9.5pt] whitespace-pre-line">{e.detail}</p>}
            </div>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="ml-[3.2mm] border-l-[1.5px] pl-[5mm]" style={{ borderColor: `${theme.accent}66` }}>
      {entries.map((e, i) => (
        <div key={i} className="print-avoid-break relative pb-2.5 last:pb-0">
          <span className="absolute top-[1.2mm] left-[-6.6mm] h-[2.8mm] w-[2.8mm] rounded-full border-2 bg-white" style={{ borderColor: theme.accent }} />
          {e.when && (
            <p className="text-[8.5pt] font-bold tracking-[0.04em] uppercase" style={{ color: theme.accent }}>
              {e.when}
            </p>
          )}
          <p className="font-bold">{e.title || '—'}</p>
          {e.sub && (
            <p className="text-[10pt]" style={{ color: theme.muted }}>
              {e.sub}
            </p>
          )}
          {e.detail && <p className="mt-0.5 text-[9.5pt] whitespace-pre-line">{e.detail}</p>}
        </div>
      ))}
    </div>
  )
}

const None = ({ theme }: { theme: Theme }) => (
  <p className="italic" style={{ color: theme.muted }}>
    None.
  </p>
)

const Html = ({ html, theme }: { html: string; theme: Theme }) =>
  isBlankHtml(html) ? <None theme={theme} /> : <div className="report-content text-[10.5pt] leading-snug !text-black [&_ol]:my-1 [&_p]:my-1 [&_ul]:my-1" dangerouslySetInnerHTML={{ __html: html }} />

const nonEmpty = <T extends Record<string, unknown>>(rows: Array<T>) => rows.filter((r) => Object.values(r).some((v) => typeof v === 'string' && v.trim()))

/** A lettered or numbered part of a section (Publications i–iii, Papers a–e, Memberships a–b). */
function Part({ mark, label, theme, children }: { mark: string; label: string; theme: Theme; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-bold" style={theme.id === 'official' || theme.id === 'academic' ? undefined : { color: theme.accent }}>
        {mark}. {label}
      </p>
      <div className="mt-0.5 pl-[5mm]">{children}</div>
    </div>
  )
}

// ---------------------------------------------------------------- Sections

function SectionContent({ k, d, format, theme }: { k: CvSectionKey; d: CvData; format: CvFormat; theme: Theme }) {
  switch (k) {
    case 'personal':
      return <Personal d={d} format={format} theme={theme} />
    case 'background':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.background)}
          spec={{
            head: ['Institution(s) attended', 'Programme(s)', 'Period of education'],
            widths: ['38%', '42%', '20%'],
            cells: (r) => [r.institution, r.programme, `${r.period}${r.ongoing ? ' (ongoing)' : ''}`],
            entry: (r) => ({ when: `${r.period}${r.ongoing ? ' (ongoing)' : ''}`, title: r.programme, sub: r.institution }),
          }}
        />
      )
    case 'qualifications': {
      const awarded = (r: CvData['qualifications'][number]) => (r.ongoing && format === 'NON_TEACHING' ? `Ongoing${r.awarded ? ` (${r.awarded})` : ''}` : r.awarded)
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.qualifications)}
          spec={{
            head: ['Institution(s) attended', 'Qualification(s)', 'Date awarded'],
            widths: ['38%', '42%', '20%'],
            cells: (r) => [r.institution, r.qualification, awarded(r)],
            entry: (r) => ({ when: awarded(r), title: r.qualification, sub: r.institution }),
          }}
        />
      )
    }
    case 'employment': {
      const duties = format === 'NON_TEACHING'
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.employment)}
          spec={{
            head: ['Date(s)', 'Place of work', 'Rank', 'Position(s) held'],
            widths: ['16%', '34%', '25%', '25%'],
            cells: (r) => [
              <span key="p" className="whitespace-nowrap">
                {r.period}
              </span>,
              r.employer,
              r.rank,
              <>
                {r.position || '—'}
                {duties && r.duties && (
                  <span className="mt-1 block text-[9.5pt] whitespace-pre-line">
                    <span className="font-bold">Duties: </span>
                    {r.duties}
                  </span>
                )}
              </>,
            ],
            entry: (r) => ({ when: r.period, title: join(r.rank, r.position), sub: r.employer, detail: duties && r.duties ? `Duties: ${r.duties}` : undefined }),
          }}
        />
      )
    }
    case 'leadership':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.leadership)}
          spec={{ head: ['Position', 'Unit', 'Dates'], widths: ['40%', '40%', '20%'], cells: (r) => [r.position, r.unit, r.period], entry: (r) => ({ when: r.period, title: r.position, sub: r.unit }) }}
        />
      )
    case 'research':
      return d.research ? <p className="whitespace-pre-line">{d.research}</p> : <None theme={theme} />
    case 'achievements':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.achievements)}
          spec={{
            head: ['Achievement / award / grant', 'Details', 'Date'],
            widths: ['40%', '42%', '18%'],
            cells: (r) => [r.title, r.details, r.date],
            entry: (r) => ({ when: r.date, title: r.title, sub: r.details }),
          }}
        />
      )
    case 'workshops':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.workshops)}
          spec={{
            head: ['Workshop / conference / seminar', 'Place', 'Dates', 'Role played'],
            widths: ['42%', '22%', '18%', '18%'],
            cells: (r) => [r.title, r.place, r.dates, r.role],
            entry: (r) => ({ when: r.dates, title: r.title, sub: join(r.place, r.role && `Role: ${r.role}`) }),
          }}
        />
      )
    case 'teaching':
    case 'supervision':
    case 'mentoring':
      return <Html html={d[k]} theme={theme} />
    case 'publications':
      return (
        <div className="space-y-2">
          {PUBLICATION_PARTS.map(([key, label], i) => (
            <Part key={key} mark={['i', 'ii', 'iii'][i]!} label={label} theme={theme}>
              <Html html={d.publications[key]} theme={theme} />
            </Part>
          ))}
        </div>
      )
    case 'papers':
      return (
        <div className="space-y-2">
          {PAPER_PARTS.map(([key, label], i) => (
            <Part key={key} mark={'abcde'[i]!} label={label} theme={theme}>
              <Html html={d.papers[key]} theme={theme} />
            </Part>
          ))}
        </div>
      )
    case 'committees':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.committees)}
          spec={{ head: ['Committee / board', 'Role played', 'Dates'], widths: ['54%', '26%', '20%'], cells: (r) => [r.name, r.role, r.dates], entry: (r) => ({ when: r.dates, title: r.name, sub: r.role }) }}
        />
      )
    case 'community':
      return (
        <EntryList
          theme={theme}
          rows={nonEmpty(d.community)}
          spec={{ head: ['Service', 'Place', 'Dates'], widths: ['54%', '26%', '20%'], cells: (r) => [r.name, r.place, r.dates], entry: (r) => ({ when: r.dates, title: r.name, sub: r.place }) }}
        />
      )
    case 'memberships':
      return (
        <div className="space-y-2">
          {(
            [
              ['professional', 'a', 'Professional body'],
              ['associations', 'b', format === 'NON_TEACHING' ? 'Associations' : 'Association'],
            ] as const
          ).map(([key, mark, label]) => (
            <Part key={key} mark={mark} label={label} theme={theme}>
              <EntryList
                theme={theme}
                rows={nonEmpty(d.memberships[key])}
                spec={{ head: ['Name of the body', 'Date joined'], widths: ['78%', '22%'], cells: (r) => [r.name, r.joined], entry: (r) => ({ when: r.joined && `Joined ${r.joined}`, title: r.name }) }}
              />
            </Part>
          ))}
        </div>
      )
    case 'hobbies':
      return d.hobbies ? <p className="whitespace-pre-line">{d.hobbies}</p> : <None theme={theme} />
    case 'referees': {
      const refs = nonEmpty(d.referees)
      if (!refs.length) return <None theme={theme} />
      const boxed = theme.id !== 'official' && theme.id !== 'academic'
      return (
        <ol className="grid grid-cols-2 gap-x-6 gap-y-3">
          {refs.map((r, i) => (
            <li key={i} className={`print-avoid-break ${boxed ? 'border-l-[3px] pl-[3mm]' : ''}`} style={boxed ? { borderColor: theme.accent } : undefined}>
              <p className="font-bold">
                {i + 1}. {r.name || '—'}
              </p>
              {r.position && <p>{r.position}</p>}
              {r.address && <p className="whitespace-pre-line">{r.address}</p>}
              {r.phone && <p>Tel: {r.phone}</p>}
              {r.email && <p className="break-all">Email: {r.email}</p>}
            </li>
          ))}
        </ol>
      )
    }
    case 'cvDate':
      return <p>{d.cvDate ? date(d.cvDate, 'long') : '—'}</p>
  }
}

function Personal({ d, format, theme }: { d: CvData; format: CvFormat; theme: Theme }) {
  const p = d.personal
  const age = ageOn(p.dob, d.cvDate)
  const web = WEB_PARTS.filter(([key]) => p.web[key]).map(([key, label]) => `${label}: ${p.web[key]}`)
  const items: Array<[string, string, React.ReactNode, boolean?]> = [
    ['a', 'Name of staff', p.name],
    ['b', 'Date of birth and age', p.dob ? `${date(p.dob, 'long')}${age !== null ? ` (${age} years)` : ''}` : ''],
    ['c', 'Sex', p.sex],
    ['d', 'Nationality and hometown', [p.nationality, p.hometown].filter(Boolean).join(' · ')],
    ['e', 'Religion', p.religion],
    ['f', 'Marital status', p.maritalStatus],
    [
      'g',
      'Permanent and current address',
      (p.permanentAddress || p.currentAddress) && (
        <>
          {p.permanentAddress && <span className="block whitespace-pre-line">Permanent: {p.permanentAddress}</span>}
          {p.currentAddress && <span className="block whitespace-pre-line">Current: {p.currentAddress}</span>}
        </>
      ),
      true,
    ],
    [
      'h',
      'Email address and telephone number(s)',
      [p.institutionalEmail, p.otherEmail, p.phones].some(Boolean) && (
        <>
          {(p.institutionalEmail || p.otherEmail) && <span className="block">{[p.institutionalEmail, p.otherEmail].filter(Boolean).join(' · ')}</span>}
          {p.phones && <span className="block">Tel: {p.phones}</span>}
        </>
      ),
      true,
    ],
    [
      'i',
      'Web presence',
      web.length
        ? web.map((w) => (
            <span key={w} className="block break-all">
              {w}
            </span>
          ))
        : format === 'STAFF'
          ? 'Not applicable'
          : '',
      true,
    ],
  ]
  if (theme.personal === 'grid') {
    return (
      <dl className="grid grid-cols-2 gap-x-[6mm] gap-y-2">
        {items.map(([letter, label, value, wide]) => (
          <div key={letter} className={`print-avoid-break border-b border-[#e5e7eb] pb-1.5 ${wide ? 'col-span-2' : ''}`}>
            <dt className="text-[8.5pt] font-bold tracking-[0.04em] uppercase" style={{ color: theme.accent }}>
              {letter}. {label}
            </dt>
            <dd className="mt-0.5">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <table className="text-[10.5pt]">
      <tbody>
        {items.map(([letter, label, value]) => (
          <tr key={letter} className="print-avoid-break">
            <td className="w-[52mm] py-0.5 pr-2 align-top">
              {letter}. <span className="font-bold">{label}</span>
            </td>
            <td className="py-0.5 align-top">{value || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

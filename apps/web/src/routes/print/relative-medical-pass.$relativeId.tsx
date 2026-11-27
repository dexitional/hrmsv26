import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, HeartPulse, Printer } from 'lucide-react'
import { api, errorMessage } from '#/lib/api-client'
import { date, genderLabel } from '#/lib/format'
import { statusLabel } from '#/lib/labels'
import type { RelativeMedicalPass } from '#/lib/relative-medical-pass'
import { Button } from '#/components/ui/button'

export const Route = createFileRoute('/print/relative-medical-pass/$relativeId')({
  head: () => ({ meta: [{ title: 'Relative medical pass · University Hospital' }] }),
  component: MedicalPass,
})

function MedicalPass() {
  const { relativeId } = Route.useParams()
  const { data, isLoading, error } = useQuery({
    queryKey: ['portal', 'relative-medical-pass', relativeId],
    queryFn: () => api.get<RelativeMedicalPass>(`/portal/relatives/${relativeId}/medical-pass`),
    staleTime: 0, gcTime: 0, retry: false,
  })
  return (
    <main className="medical-pass-page min-h-dvh bg-slate-100 px-3 py-6 text-primary">
      <style>{`
        .medical-pass-card { width: 105mm; min-height: 74mm; box-sizing: border-box; }
        @media screen and (max-width: 420px) { .medical-pass-card { width: 100%; } }
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          .medical-pass-page { min-height: 0 !important; padding: 0 !important; background: white !important; }
          .medical-pass-card { margin: 0 !important; width: 105mm !important; box-shadow: none !important; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }
      `}</style>
      <div className="no-print mx-auto mb-6 flex max-w-xl items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm"><Link to="/portal/profile"><ArrowLeft /> HR Profile</Link></Button>
        <Button onClick={() => window.print()} disabled={!data || Boolean(error) || isLoading}><Printer /> Print / Save PDF</Button>
      </div>
      {isLoading && <p role="status" className="text-center text-sm">Preparing medical pass…</p>}
      {error && <p role="alert" className="mx-auto max-w-md rounded-xl bg-white p-5 text-center text-sm">{errorMessage(error)}</p>}
      {data && !error && (
        <article className="medical-pass-card print-font mx-auto overflow-hidden rounded-xl border border-primary/25 bg-white shadow-lg" aria-label="Relative medical pass">
          <header className="flex items-center gap-3 bg-primary px-4 py-3 text-white">
            <img src="/ucc-crest-sm.png" alt="UCC crest" className="h-11 w-10 shrink-0 object-contain" />
            <div className="min-w-0 flex-1"><p className="text-[9px] font-semibold tracking-[0.16em] uppercase">University of Cape Coast</p><h1 className="text-base font-extrabold">University Hospital</h1></div>
            <HeartPulse className="size-7 shrink-0 text-pink-200" />
          </header>
          <div className="flex items-center justify-between gap-2 border-b border-pink-200 bg-pink-50 px-4 py-2">
            <h2 className="text-[10px] font-bold tracking-widest uppercase">Relative medical pass</h2>
            <span className="font-mono text-sm font-extrabold">{data.relative.code}</span>
          </div>
          <div className="space-y-3 px-4 py-3">
            <p className="text-lg leading-tight font-extrabold break-words">{data.relative.name}</p>
            <dl className="grid grid-cols-3 gap-2 text-[11px]">
              <div><dt className="text-[9px] text-slate-500">Relationship</dt><dd className="font-semibold">{statusLabel(data.relative.relation ?? '') || '—'}</dd></div>
              <div><dt className="text-[9px] text-slate-500">Date of birth</dt><dd className="font-semibold">{date(data.relative.dob)}</dd></div>
              <div><dt className="text-[9px] text-slate-500">Gender</dt><dd className="font-semibold">{genderLabel(data.relative.gender)}</dd></div>
            </dl>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[9px] text-slate-500">Staff member · <span className="font-mono">{data.staff.staffNo}</span></p>
              <p className="text-xs font-bold break-words">{data.staff.name}</p>
            </div>
          </div>
          <footer className="border-t border-dashed border-primary/20 px-4 py-2 text-[8px] leading-relaxed text-slate-600">
            <p>Present at University Hospital reception. Eligibility is confirmed by the hospital.</p>
            <p className="mt-1 flex justify-between gap-2"><span>UCC HRMS · Staff relative</span><span>Printed {date(data.generatedAt.slice(0, 10))}</span></p>
          </footer>
        </article>
      )}
      {data && !error && <p className="no-print mx-auto mt-4 max-w-sm text-center text-xs text-slate-500">Print at 100% scale on A4, then cut around the pass. Turn off browser headers and footers.</p>}
    </main>
  )
}

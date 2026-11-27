import {
  Award,
  BadgeCheck,
  BookOpen,
  Check,
  FileText,
  GraduationCap,
  Mic,
  TrendingUp,
  UserRoundSearch,
  X,
} from 'lucide-react'
import { cn } from '@hrms/ui'
import { PROMOTION_LEVELS } from '@hrms/db/types'
import { date, dateTime, relative } from '#/lib/format'
import { properName } from '#/lib/text-case'
import { DocLink } from './file-view'
import { TYPE_LABELS } from './labels'
import { Rich, SectionHeading, SubHeading, Surface } from './profile-blocks'
import { StaffFormCard, hasStaffForm } from './staff-form-view'

type R = Record<string, any>
const JOURNEY = [0, 1, 2, 3, 4, 5, 6, 7]
/** Senior and junior staff: submitted → head of department → Directorate of HR → decision. */
const STAFF_JOURNEY = [0, 1, 4, 7]

// Legacy publications can contain either an HTTP URL or a bare DOI.
function publicationHref(value: string | null | undefined) {
  const link = value?.trim()
  if (!link) return undefined
  if (/^https?:\/\//i.test(link)) return link
  if (/^10\.\d{4,9}\/\S+$/i.test(link)) return `https://doi.org/${link}`
  return undefined
}

function serviceLength(value: string | null | undefined) {
  if (!value || value.startsWith('0000')) return ''
  const started = new Date(value.slice(0, 10) + 'T00:00:00')
  const now = new Date()
  if (!Number.isFinite(started.getTime()) || started > now) return ''
  const anniversaryPending =
    now.getMonth() < started.getMonth() || (now.getMonth() === started.getMonth() && now.getDate() < started.getDate())
  const years = now.getFullYear() - started.getFullYear() - Number(anniversaryPending)
  return years === 0 ? "Less than a year's service" : `${years} year${years === 1 ? "'s" : "s'"} service`
}

/** Applicant's dossier in the profile layout specified in TOPUP.md. */
export function PromotionProfile({ file, docHref }: { file: R; docHref: (path: string) => string }) {
  const form = (file.details ?? {}) as R
  const papers = (file.papers ?? []) as Array<R>
  const activities = (file.trail ?? []) as Array<R>
  const level = Number(file.promoStatus)
  const stage = Number(file.stageStatus)
  const staffRoute = Boolean(file.staffRoute)
  // A staff file HR moved through extra stages still shows where it is.
  const journey = staffRoute ? [...new Set([...STAFF_JOURNEY, ...(level > 0 && level < 8 ? [level] : [])])].sort((a, b) => a - b) : JOURNEY
  const draft = level === 0
  const rejected = level === 8 || (level === 7 && stage === 2)
  const approved = level === 7 && !rejected
  const returned = !draft && !rejected && [8, 9, 10, 11, 13].includes(stage)
  const stoppedAt = Math.min(7, Math.max(1, ...activities.map((x) => Number(x.promoStatus)).filter((n) => n < 8)))
  const currentStep = level === 8 ? stoppedAt : level
  const isReturn = (x: R) => /^(re-submit|reverse|return)/i.test(x.stageActivity ?? '')
  const docs: Array<[string, string | null | undefined]> = [
    ['Application letter', file.appLetter || form.appLetter],
    ['Application form', file.applyForm],
    ['Curriculum vitae', file.promoDoc1 || form.appCv],
    ['Supporting document', form.appCv && form.appCv !== file.promoDoc1 && file.promoDoc1 ? form.appCv : null],
    ['Papers', file.promoDoc2 || form.papers],
    ['Supporting papers', form.papers && form.papers !== file.promoDoc2 && file.promoDoc2 ? form.papers : null],
    ['Signature', form.signature],
  ]
  return (
    <div className="space-y-10 pt-6 pb-6">
      {/* Approval journey */}
      <section>
        <SectionHeading>Approval journey</SectionHeading>
        <Surface className="px-5 py-6">
          <ol className={cn('grid gap-y-6', staffRoute ? (journey.length > 4 ? 'grid-cols-5' : 'grid-cols-4') : 'grid-cols-4 sm:grid-cols-8')}>
            {journey.map((l, i) => {
              const done = l < currentStep || (approved && l === 7)
              const here = currentStep === l
              const failedHere = rejected && here
              return (
                <li
                  key={l}
                  aria-current={here ? 'step' : undefined}
                  className="relative flex flex-col items-center text-center"
                >
                  {i > 0 && (
                    <span
                      className={cn(
                        'absolute top-4 right-1/2 h-0.5 w-full -translate-y-1/2',
                        !staffRoute && i === 4 && 'hidden sm:block',
                        done || here ? 'bg-primary' : 'bg-slate-200',
                      )}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cn(
                      'relative z-[1] flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold',
                      failedHere
                        ? 'border-destructive bg-destructive text-white'
                        : done
                          ? 'border-primary bg-primary text-white'
                          : here
                            ? returned
                              ? 'border-warning bg-warning-light text-warning-light-foreground'
                              : 'fresh-dot border-primary bg-white text-primary'
                            : 'border-slate-200 bg-white text-slate-400',
                    )}
                  >
                    {failedHere ? <X className="size-4" /> : done ? <Check className="size-4" /> : l + 1}
                  </span>
                  <span
                    className={cn(
                      'mt-2 px-1 text-[0.7rem] leading-tight',
                      done || here ? 'font-semibold text-slate-800' : 'text-muted-foreground',
                    )}
                  >
                    {l === 0 && draft ? 'Draft' : l === 7 && rejected ? 'Decision' : PROMOTION_LEVELS[l]}
                  </span>
                </li>
              )
            })}
          </ol>
          <div
            className={cn(
              'mt-6 flex flex-wrap items-center gap-2 rounded-xl px-4 py-3 text-sm',
              rejected
                ? 'bg-secondary-light text-secondary-light-foreground'
                : returned
                  ? 'bg-warning-light text-warning-light-foreground'
                  : 'bg-primary-soft text-primary',
            )}
          >
            <span className="font-bold">Now:</span>
            {file.state?.label ?? (draft ? 'Draft — not submitted' : (PROMOTION_LEVELS[level] ?? 'In progress'))}
            {!returned && !draft && !rejected && level < 7 && activities.at(-1) && (
              <span className="opacity-70">
                — last action: {activities.at(-1)!.stageActivity?.toLowerCase()}{' '}
                {relative(activities.at(-1)!.activityDate)}
              </span>
            )}
          </div>
        </Surface>
      </section>

      {/* Summary */}
      <section>
        <SectionHeading>At a glance</SectionHeading>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Present rank', properName(form.presentRank || file.currentRank), form.prEdate ? `Since ${date(form.prEdate)}` : ''],
            [
              'Applying for',
              properName(file.appliedRank),
              Number(file.type) === 0 ? properName(file.promoComments) : TYPE_LABELS[Number(file.type)],
            ],
            ['First appointed', date(file.firstAppointDate), serviceLength(file.firstAppointDate)],
            [
              'Other position held',
              form.presentRankIfany || 'None stated',
              form.ppEdate ? `Since ${date(form.ppEdate)}` : '',
            ],
          ].map(([label, value, sub]) => (
            <Surface key={label} className="p-4 transition-shadow hover:shadow-md">
              <p className="eyebrow">{label}</p>
              <p className="mt-1.5 text-base font-bold text-slate-900">{value || '—'}</p>
              {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
            </Surface>
          ))}
        </div>
      </section>

      {/* Focus & expertise */}
      {(form.areaSpecialization || form.researchMajorProjects) && (
        <section>
          <SectionHeading>Focus &amp; expertise</SectionHeading>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <Surface className="p-6">
              <SubHeading icon={GraduationCap}>Area(s) of specialization</SubHeading>
              <Rich html={form.areaSpecialization} />
            </Surface>
            <Surface className="p-6">
              <SubHeading icon={BookOpen}>Research &amp; major projects</SubHeading>
              <Rich html={form.researchMajorProjects} clampAt={600} />
            </Surface>
          </div>
        </section>
      )}

      {/* Senior and junior staff: Part I of their form, as submitted (Parts II and III are confidential to HR). */}
      {staffRoute && hasStaffForm(form) && (
        <section>
          <SectionHeading>Your application form</SectionHeading>
          <StaffFormCard details={form} applicant={{ fullName: file.fullName, staffNo: file.staffNo }} />
        </section>
      )}

      {/* Background: qualifications | processing journey */}
      <section>
        <SectionHeading>Background &amp; processing</SectionHeading>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-3">
            <SubHeading icon={GraduationCap}>Education &amp; qualifications</SubHeading>
            {[
              [staffRoute ? 'Educational qualifications' : 'First degree(s)', form.firstDegreeDetails],
              ['Postgraduate degree(s)', form.pgDegreeDetails],
              [staffRoute ? 'Professional & other qualifications' : 'Other qualifications', form.otherQualification],
            ]
              .filter(([, html]) => html)
              .map(([label, html]) => (
                <Surface key={label} className="p-4">
                  <p className="mb-1 text-sm font-bold text-primary">{label}</p>
                  <Rich html={html} clampAt={900} />
                </Surface>
              ))}
            {!form.firstDegreeDetails && !form.pgDegreeDetails && !form.otherQualification && (
              <Surface className="p-4 text-sm text-muted-foreground">No qualifications provided.</Surface>
            )}
          </div>
          <div>
            <SubHeading icon={TrendingUp}>Processing record</SubHeading>
            <div className="relative pl-6">
              <span className="absolute top-2 bottom-2 left-[5px] w-px bg-border" aria-hidden="true" />
              {activities.length === 0 && <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
              <ol className="space-y-4">
                {activities.map((x) => {
                  const back = isReturn(x)
                  const no = Number(x.activity) === 2
                  return (
                    <li key={x.id} className="relative">
                      <span
                        className={cn(
                          'absolute top-1.5 -left-[23px] size-3 rounded-full border-2 border-white ring-1',
                          no
                            ? 'bg-destructive ring-red-200'
                            : back
                              ? 'bg-warning ring-amber-200'
                              : 'bg-primary ring-primary/20',
                        )}
                        aria-hidden="true"
                      />
                      <p className="text-sm leading-snug font-semibold text-slate-900">{x.stageActivity}</p>
                      <p className="text-xs text-muted-foreground">
                        {PROMOTION_LEVELS[Number(x.promoStatus)] ?? ''} · {dateTime(x.activityDate)}
                      </p>
                      {x.comments && (
                        <p className="mt-1 text-sm break-words whitespace-pre-line text-slate-600">{x.comments}</p>
                      )}
                      {(x.actorName || x.actorUnit) && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {[x.actorName, x.actorUnit].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {[
                        ['Attached document', x.stageFile],
                        ['Updated CV', x.updatedcv],
                        ['Updated papers', x.updatedpapers],
                        ['Updated application form', x.updatedform],
                      ]
                        .filter(([, path]) => path)
                        .map(([label, path]) => (
                          <div key={label} className="mt-1">
                            <DocLink path={path} label={label} href={docHref} />
                          </div>
                        ))}
                    </li>
                  )
                })}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Teaching & duties */}
      {(form.teachingDutiesExperience || form.previousPostDuties) && (
        <section>
          <SectionHeading>{staffRoute ? 'Posts & duties' : 'Teaching & duties'}</SectionHeading>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {form.teachingDutiesExperience && (
              <figure className="min-w-0 border-l-[3px] border-primary pl-5">
                <Rich html={form.teachingDutiesExperience} clampAt={800} />
                <figcaption className="eyebrow mt-2">{staffRoute ? 'Posts held in this University' : 'Teaching duties & experience'}</figcaption>
              </figure>
            )}
            {form.previousPostDuties && (
              <figure className="min-w-0 border-l-[3px] border-secondary-strong pl-5">
                <Rich html={form.previousPostDuties} clampAt={800} />
                <figcaption className="eyebrow mt-2">{staffRoute ? 'Posts before joining the University' : 'Duties in previous post(s)'}</figcaption>
              </figure>
            )}
          </div>
        </section>
      )}

      {/* Publications */}
      {(form.publicationsForPreviousPromotion || form.newPublicationSubmitted || papers.length > 0) && (
        <section>
          <SectionHeading
            aside={
              papers.length > 0 && (
                <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
                  {papers.length} {staffRoute ? 'document' : 'paper'}
                  {papers.length === 1 ? '' : 's'} listed
                </span>
              )
            }
          >
            {staffRoute ? 'Supporting documents' : 'Publications'}
          </SectionHeading>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {form.newPublicationSubmitted && (
              <Surface className="p-6">
                <SubHeading icon={BookOpen}>Submitted for this application</SubHeading>
                <Rich html={form.newPublicationSubmitted} />
              </Surface>
            )}
            {form.publicationsForPreviousPromotion && (
              <Surface className="p-6">
                <SubHeading icon={BookOpen}>Submitted for the previous promotion</SubHeading>
                <Rich html={form.publicationsForPreviousPromotion} />
              </Surface>
            )}
          </div>
          {papers.length > 0 && (
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              {papers.map((p, i) => (
                <li
                  key={p.id}
                  className="flex items-start gap-3 rounded-xl border bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft font-mono text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <span className="min-w-0 break-words text-sm leading-snug font-medium text-slate-800">
                    {p.title}
                    {publicationHref(p.link) && (
                      <a
                        href={publicationHref(p.link)}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-1.5 text-xs font-semibold text-primary hover:underline"
                      >
                        link →
                      </a>
                    )}
                    {p.file && (
                      <span className="mt-2 block">
                        <DocLink path={p.file} label="PDF" href={docHref} />
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {/* Engagements */}
      {form.conferenceSeminarsEtc && (
        <section>
          <SectionHeading>Engagements</SectionHeading>
          <Surface className="p-6">
            <SubHeading icon={Mic}>{staffRoute ? 'Training, courses & workshops' : 'Conferences, seminars & workshops'}</SubHeading>
            <Rich html={form.conferenceSeminarsEtc} />
          </Surface>
        </section>
      )}

      {/* Honors & affiliations */}
      {(form.prizesGrantAward || form.professionalMembershipBodies) && (
        <section>
          <SectionHeading>Honors &amp; affiliations</SectionHeading>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {form.prizesGrantAward && (
              <Surface className="p-6">
                <div className="mb-3 flex size-9 items-center justify-center rounded-full bg-warning-light text-warning-light-foreground">
                  <Award className="size-4" />
                </div>
                <p className="mb-2 text-sm font-bold text-primary">Prizes, grants &amp; awards</p>
                <Rich html={form.prizesGrantAward} />
              </Surface>
            )}
            {form.professionalMembershipBodies && (
              <Surface className="p-6">
                <div className="mb-3 flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <BadgeCheck className="size-4" />
                </div>
                <p className="mb-2 text-sm font-bold text-primary">Membership of professional bodies</p>
                <Rich html={form.professionalMembershipBodies} />
              </Surface>
            )}
          </div>
        </section>
      )}

      {(form.otherRelevantInfo || form.studAppraisal) && (
        <section>
          <SectionHeading>Other information</SectionHeading>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {form.otherRelevantInfo && (
              <Surface className="p-6 lg:col-span-2">
                <Rich html={form.otherRelevantInfo} />
              </Surface>
            )}
            {form.studAppraisal && (
              <Surface className="p-6">
                <SubHeading icon={GraduationCap}>Student appraisal</SubHeading>
                <Rich html={form.studAppraisal} />
              </Surface>
            )}
          </div>
        </section>
      )}

      {/* Documents & assessors */}
      <section>
        <SectionHeading>Documents &amp; assessors</SectionHeading>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="grid gap-3 sm:grid-cols-2">
            {docs
              .filter(([, path]) => path)
              .map(([label, path]) => (
                <Surface key={label} className="flex items-center gap-3 p-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800">{label}</span>
                    <DocLink path={path} label="Open document" href={docHref} />
                  </span>
                </Surface>
              ))}
            {docs.every(([, path]) => !path) && (
              <Surface className="p-4 text-sm text-muted-foreground sm:col-span-2">No documents attached.</Surface>
            )}
          </div>
          <Surface className="flex items-center gap-3 self-start p-4 text-sm text-muted-foreground">
            <UserRoundSearch className="size-4 shrink-0" />
            {Number(file.assessorCount) > 0
              ? `${file.assessorCount} assessor${Number(file.assessorCount) === 1 ? '' : 's'} assigned. Assessor details are confidential.`
              : 'No assessors assigned yet.'}
          </Surface>
        </div>
      </section>
    </div>
  )
}

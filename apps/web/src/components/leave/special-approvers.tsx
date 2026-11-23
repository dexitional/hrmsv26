// Leave → Special approvers (legacy leave_approver). A rule names a group of
// staff — by staff number, designation or unit — whose leave one person
// approves in the staff portal's Leave manager instead of their head. The
// approver gets the Leave manager (and their group in the Staff manager).
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Briefcase, Building2, Pencil, Plus, ShieldCheck, Trash2, UserRound, Users, X } from 'lucide-react'
import { api } from '#/lib/api-client'
import { num } from '#/lib/format'
import { properName } from '#/lib/text-case'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Dialog, DialogContent } from '#/components/ui/dialog'
import { NativeSelect } from '#/components/ui/input'
import { MultiCombobox } from '#/components/admin/combobox'
import { useConfirm } from '#/components/admin/confirm'
import { DataTable } from '#/components/admin/data-table'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useJobs, useUnits } from '#/components/admin/lookups'
import { useSave } from '#/components/admin/mutations'
import { EmptyState, StaffCell } from '#/components/admin/page'
import { RowActions } from '#/components/admin/row-actions'
import { useCan } from '#/components/admin/session'
import { StaffField } from '#/components/admin/staff-field'

type R = Record<string, any>
type Field = 'staff_no' | 'job_id' | 'unit_id'

const FIELDS: Record<Field, { label: string; icon: typeof Users; noun: string }> = {
  staff_no: { label: 'Named staff', icon: UserRound, noun: 'staff' },
  job_id: { label: 'Designations', icon: Briefcase, noun: 'designations' },
  unit_id: { label: 'Units', icon: Building2, noun: 'units' },
}

export function SpecialApproversTab() {
  const canEdit = useCan('leave', 'edit')
  const canManage = useCan('leave', 'manage')
  const { confirm, dialog } = useConfirm()
  const [editing, setEditing] = useState<R | null | undefined>(undefined)
  const [members, setMembers] = useState<R | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['leave-approvers'], queryFn: () => api.get<Array<R>>('/leave/approvers') })
  const remove = useSave((id: number) => api.delete(`/leave/approvers/${id}`), { invalidate: ['leave-approvers'], success: 'Special approver removed' })
  return (
    <>
      {dialog}
      <ApproverDialog row={editing} onClose={() => setEditing(undefined)} />
      <MembersDialog rule={members} onClose={() => setMembers(null)} />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Give a group of staff — named people, holders of designations, or members of units — one person who approves their leave instead of their head. The approver sees the group in the Leave manager and Staff manager of the staff
          portal; the group’s heads no longer see their leave applications.
        </p>
        {canEdit && (
          <Button onClick={() => setEditing(null)}>
            <Plus /> New special approver
          </Button>
        )}
      </div>
      <DataTable
        loading={isLoading}
        rows={data}
        empty={<EmptyState icon={ShieldCheck} title="No special approvers" description="Every staff member’s leave goes to their head of unit." />}
        columns={[
          { header: 'Approver', cell: (r: R) => <StaffCell staffNo={r.approver} name={r.approverName ?? `Staff ${r.approver}`} sub={properName(r.approverJob) ?? undefined} /> },
          {
            header: 'Approves leave for',
            cell: (r: R) => {
              const f = FIELDS[r.field as Field]
              const Icon = f?.icon ?? Users
              return (
                <span className="block max-w-[28rem]">
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Icon className="size-3.5 text-muted-foreground" /> {f?.label ?? r.field}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {(r.values as Array<R>).slice(0, 6).map((v) => (
                      <Badge key={v.value} dot={false}>
                        {properName(v.label) ?? v.label}
                      </Badge>
                    ))}
                    {r.values.length > 6 && <Badge dot={false}>+{r.values.length - 6} more</Badge>}
                  </span>
                </span>
              )
            },
          },
          {
            header: 'Group',
            align: 'right',
            cell: (r: R) => (
              <button type="button" onClick={() => setMembers(r)} className="font-mono text-xs font-semibold text-primary hover:underline">
                {num(r.members)} staff
              </button>
            ),
          },
          {
            header: '',
            align: 'right',
            cell: (r: R) => (
              <RowActions
                actions={[
                  { label: 'See the group', icon: Users, onSelect: () => setMembers(r) },
                  { label: 'Edit', icon: Pencil, hidden: !canEdit, onSelect: () => setEditing(r) },
                  {
                    label: 'Remove',
                    icon: Trash2,
                    danger: true,
                    hidden: !canManage,
                    onSelect: () =>
                      confirm({
                        title: 'Remove this special approver?',
                        description: `The group’s leave goes back to their heads of unit.`,
                        confirmLabel: 'Remove',
                        danger: true,
                        onConfirm: () => remove.mutateAsync(r.id),
                      }),
                  },
                ]}
              />
            ),
          },
        ]}
      />
    </>
  )
}

function ApproverDialog({ row, onClose }: { row: R | null | undefined; onClose: () => void }) {
  const open = row !== undefined
  const jobs = useJobs()
  const units = useUnits()
  const [approver, setApprover] = useState<number | null>(null)
  const [field, setField] = useState<Field>('job_id')
  const [values, setValues] = useState<Array<number>>([])
  const [staffPick, setStaffPick] = useState<number | null>(null)
  const [names, setNames] = useState<Record<number, string>>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    setError(null)
    setApprover(row?.approver ?? null)
    setField((row?.field as Field) ?? 'job_id')
    setValues(row ? (row.values as Array<R>).map((v) => Number(v.value)) : [])
    setNames(row ? Object.fromEntries((row.values as Array<R>).map((v) => [Number(v.value), v.label])) : {})
    setStaffPick(null)
  }, [open, row])
  const save = useSave((v: { approver: number; field: Field; values: Array<number> }) => (row ? api.put(`/leave/approvers/${row.id}`, v) : api.post('/leave/approvers', v)), {
    invalidate: ['leave-approvers'],
    success: row ? 'Special approver updated' : 'Special approver added',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      wide
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={row ? 'Edit special approver' : 'New special approver'}
      description="The approver gets the Leave manager in the staff portal for this group."
      busy={save.isPending}
      error={error}
      onSubmit={(e) => {
        e.preventDefault()
        if (!approver) return setError('Enter the approver’s staff number.')
        if (!values.length) return setError(`Choose at least one ${FIELDS[field].noun.replace(/s$/, '')}.`)
        save.mutate({ approver, field, values })
      }}
    >
      <Field label="Approver" required className="sm:col-span-2">
        <StaffField value={approver} onChange={(v) => setApprover((v as number) || null)} />
      </Field>
      <Field label="Approves leave for" required>
        <NativeSelect value={field} onChange={(e) => (setField(e.target.value as Field), setValues([]), setNames({}))}>
          <option value="job_id">Holders of designations</option>
          <option value="unit_id">Members of units</option>
          <option value="staff_no">Named staff</option>
        </NativeSelect>
      </Field>
      <div />
      {field === 'job_id' && (
        <Field label="Designations" required className="sm:col-span-2">
          <MultiCombobox options={jobs.data} loading={jobs.isLoading} value={values} onChange={setValues} placeholder="Choose designations…" />
        </Field>
      )}
      {field === 'unit_id' && (
        <Field label="Units" required className="sm:col-span-2">
          <MultiCombobox options={units.data} loading={units.isLoading} value={values} onChange={setValues} placeholder="Choose units…" />
        </Field>
      )}
      {field === 'staff_no' && (
        <Field label="Staff" required className="sm:col-span-2" hint="Add each staff member by number or name.">
          <div className="space-y-2">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <StaffField value={staffPick} onChange={(v) => setStaffPick((v as number) || null)} onResolved={(s) => s && setNames((n) => ({ ...n, [Number(s.staffNo)]: s.fullName }))} />
              </div>
              <Button type="button" variant="outline" disabled={!staffPick} onClick={() => staffPick && (setValues((v) => [...new Set([...v, staffPick])]), setStaffPick(null))}>
                <Plus /> Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {values.map((v) => (
                <span key={v} className="inline-flex items-center gap-1 rounded-full border bg-slate-50 py-0.5 pr-1 pl-2.5 text-xs">
                  {properName(names[v]) ?? names[v] ?? v} <span className="font-mono text-muted-foreground">{v}</span>
                  <button type="button" aria-label="Remove" className="rounded-full p-0.5 hover:bg-slate-200" onClick={() => setValues((x) => x.filter((n) => n !== v))}>
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </Field>
      )}
    </FormDialog>
  )
}

function MembersDialog({ rule, onClose }: { rule: R | null; onClose: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['leave-approvers', 'members', rule?.id], queryFn: () => api.get<Array<R>>(`/leave/approvers/${rule!.id}/members`), enabled: Boolean(rule) })
  return (
    <Dialog open={Boolean(rule)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl" title={`Leave approved by ${rule?.approverName ?? rule?.approver ?? ''}`} description={data ? `${num(data.length)} active staff in this group` : 'Loading…'}>
        <div className="max-h-[60vh] overflow-y-auto">
          <DataTable
            loading={isLoading}
            rows={data}
            empty={<EmptyState icon={Users} title="No active staff in this group" />}
            columns={[
              { header: 'Staff', cell: (r: R) => <StaffCell staffNo={r.staffNo} name={r.fullName} sub={properName(r.jobTitle) ?? undefined} /> },
              { header: 'Unit', cell: (r: R) => <span className="block max-w-64 truncate text-xs">{properName(r.unitName)}</span> },
              { header: '', align: 'right', cell: (r: R) => (Number(r.flagLeave) ? <Badge tone="warning">On leave</Badge> : null) },
            ]}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

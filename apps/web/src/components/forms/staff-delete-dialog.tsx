import { useRef, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { api } from '#/lib/api-client'
import { staffDeleteSchema } from '#/lib/staff-delete'
import type { StaffDeleteInput } from '#/lib/staff-delete'
import { useSave } from '#/components/admin/mutations'
import { Field } from '#/components/admin/form'
import { Dialog, DialogContent } from '#/components/ui/dialog'
import { Input, Textarea } from '#/components/ui/input'
import { Button } from '#/components/ui/button'

export function StaffDeleteDialog({ staff, onClose, onDeleted }: {
  staff: { staffNo: number; fullName?: string; uccMail?: string }
  onClose: () => void
  onDeleted: () => void
}) {
  const [confirmation, setConfirmation] = useState('')
  const [reason, setReason] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sending = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const save = useSave((data: StaffDeleteInput) => api.delete(`/staff/${staff.staffNo}`, data), {
    invalidate: ['staff', 'lookups', 'portal', 'audit'],
    success: 'Staff member deleted. HR history has been retained.',
    onDone: () => { onDeleted(); onClose() },
    onError: setError,
  })
  const ready = confirmation.trim() === String(staff.staffNo) && reason.trim().length >= 3 && acknowledged
  return <Dialog open onOpenChange={(open) => { if (!open && !sending.current) onClose() }}>
    <DialogContent title="Delete staff?" description="Confirm the staff member and the reason before proceeding." onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus() }}>
      <form className="space-y-5" noValidate onSubmit={async (event) => {
        event.preventDefault()
        if (sending.current) return
        const parsed = staffDeleteSchema.safeParse({ confirmation, reason, acknowledged })
        if (!parsed.success) { setError(parsed.error.issues[0]!.message); return }
        if (parsed.data.confirmation !== String(staff.staffNo)) { setError('The staff number does not match.'); return }
        setError(null)
        sending.current = true
        try { await save.mutateAsync(parsed.data) } catch { /* useSave displays the error and keeps the form open. */ }
        finally { sending.current = false }
      }}>
        <div className="rounded-xl border border-destructive/20 bg-secondary-soft p-4">
          <p className="font-bold text-primary">{staff.fullName || 'Staff member'}</p>
          <p className="mt-1 font-mono text-sm text-primary">Staff number: {staff.staffNo}</p>
          {staff.uccMail && <p className="mt-1 break-all text-xs text-muted-foreground">{staff.uccMail}</p>}
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">This removes the person from staff lists and prevents staff portal access. Linked HR records and audit history are retained.</p>
        </div>
        <Field label="Reason for deletion" required htmlFor="delete-staff-reason">
          <Textarea id="delete-staff-reason" rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} disabled={save.isPending} />
        </Field>
        <Field label={`Type ${staff.staffNo} to confirm`} required htmlFor="delete-staff-confirmation">
          <Input id="delete-staff-confirmation" inputMode="numeric" autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} disabled={save.isPending} />
        </Field>
        <label className="flex items-start gap-2.5 text-xs leading-relaxed">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} disabled={save.isPending} />
          I understand that this staff member will be removed from staff lists and lose staff portal access.
        </label>
        {error && <p role="alert" className="rounded-xl bg-secondary-soft p-3 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button type="button" variant="outline" ref={cancel} disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="destructive" disabled={!ready || save.isPending}>{save.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete staff</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}

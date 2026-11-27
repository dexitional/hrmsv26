import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { api } from '#/lib/api-client'
import { STAFF_EXIT_TYPES, staffExitSchema } from '#/lib/staff-exit'
import type { StaffExitInput } from '#/lib/staff-exit'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { useSave } from '#/components/admin/mutations'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'

export function StaffExitDialog({
  staff,
  onClose,
}: {
  staff: {
    staffNo: number
    fullName?: string
    staffStatus?: string
    exitDate?: string | null
    exitRemark?: string | null
  }
  onClose: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StaffExitInput>({
    resolver: zodResolver(staffExitSchema),
    defaultValues: {
      staffNo: Number(staff.staffNo),
      exitDate: staff.exitDate && !staff.exitDate.startsWith('0000') ? staff.exitDate.slice(0, 10) : '',
      exitRemark: staff.exitRemark ?? '',
      staffStatus: STAFF_EXIT_TYPES.some((type) => type.value === staff.staffStatus)
        ? (staff.staffStatus as StaffExitInput['staffStatus'])
        : undefined,
    },
  })
  const save = useSave((data: StaffExitInput) => api.post(`/staff/${staff.staffNo}/exit`, data), {
    invalidate: ['staff', 'portal', 'audit'],
    success: 'End-of-service details saved',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Exit Staff"
      description={staff.fullName ? `End-of-service details for ${staff.fullName}.` : 'Record end-of-service details.'}
      busy={save.isPending}
      error={error}
      submitLabel="Save exit details"
      onSubmit={handleSubmit((data) => {
        if (save.isPending) return
        setError(null)
        save.mutate(data)
      })}
    >
      <Field label="Staff Number" htmlFor="exit-staff-no" error={errors.staffNo?.message}>
        <Input
          id="exit-staff-no"
          {...register('staffNo', { valueAsNumber: true })}
          readOnly
          className="bg-muted font-mono"
        />
      </Field>
      <Field label="Exit Date" htmlFor="exit-date" required error={errors.exitDate?.message}>
        <Input id="exit-date" type="date" {...register('exitDate')} disabled={save.isPending} />
      </Field>
      <Field
        label="Exit Type"
        htmlFor="exit-type"
        required
        error={errors.staffStatus?.message}
        className="sm:col-span-2"
      >
        <NativeSelect id="exit-type" {...register('staffStatus')} disabled={save.isPending}>
          <option value="">Choose an exit type</option>
          {STAFF_EXIT_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label="Exit Reason"
        htmlFor="exit-reason"
        required
        error={errors.exitRemark?.message}
        className="sm:col-span-2"
      >
        <Textarea id="exit-reason" rows={3} maxLength={2000} {...register('exitRemark')} disabled={save.isPending} />
      </Field>
      <p className="rounded-xl bg-primary-soft px-4 py-3 text-xs leading-relaxed text-primary sm:col-span-2">
        Saving updates the staff status immediately, including when the exit date is in the future. Portal access
        follows the selected status. This change is recorded in the admin activity log.
      </p>
    </FormDialog>
  )
}

import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from '@tanstack/react-router'
import { Loader2, Save } from 'lucide-react'
import type { z } from 'zod'
import { api } from '#/lib/api-client'
import { circularContentSchema, CIRCULAR_SMS_MAX } from '#/lib/schemas'
import { Button } from '#/components/ui/button'
import { Input, Textarea } from '#/components/ui/input'
import { Field, FormActions, FormSection } from '#/components/admin/form'
import { FileField } from '#/components/admin/file-upload'
import { useSave } from '#/components/admin/mutations'

type InputValues = z.input<typeof circularContentSchema>
export function CircularContentForm({ circular }: { circular: Record<string, any> }) {
  const navigate = useNavigate()
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<InputValues>({
    resolver: zodResolver(circularContentSchema),
    defaultValues: Object.fromEntries(
      ['letterNo', 'subject', 'message', 'smsNote', 'attachment', 'attachmentName'].map((key) => [
        key,
        circular[key] ?? '',
      ]),
    ),
  })
  const save = useSave(
    (values: InputValues) => api.patch<{ id: number }>(`/circulars/${circular.id}/content`, values),
    {
      invalidate: ['circulars', 'portal', 'audit'],
      success: 'Circular updated',
      onDone: () => navigate({ to: '/admin/circulars/$id', params: { id: String(circular.id) } }),
    },
  )
  const attachmentName = watch('attachmentName')
  const error = (field: keyof InputValues) => (errors[field] as { message?: string } | undefined)?.message
  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => save.mutate(values))}
      className="rounded-2xl border bg-white p-6 max-md:p-4"
    >
      <p className="mb-5 rounded-xl bg-primary-soft px-4 py-3 text-sm leading-6 text-primary">
        Changes update this circular and its existing staff portal copies. Saving does not resend SMS or email. The
        original recipients and publication status are kept.
      </p>
      <FormSection title="Edit circular" description="Correct the notice or replace its attached document.">
        <Field label="Reference / letter number" error={error('letterNo')}>
          <Input {...register('letterNo')} className="font-mono" />
        </Field>
        <Field label="Subject" required error={error('subject')}>
          <Input {...register('subject')} />
        </Field>
        <Field label="Message" error={error('message')} className="sm:col-span-2">
          <Textarea rows={8} {...register('message')} />
        </Field>
        <Field
          label="Short note"
          error={error('smsNote')}
          hint="Used in circular previews and when retrying undelivered SMS."
          className="sm:col-span-2"
        >
          <Textarea rows={3} maxLength={CIRCULAR_SMS_MAX} {...register('smsNote')} />
        </Field>
        <Field label="Circular document (PDF)" error={error('attachment')} className="sm:col-span-2">
          <Controller
            control={control}
            name="attachment"
            render={({ field }) => (
              <FileField
                accept=".pdf,application/pdf"
                endpoint="/files/pdf"
                value={{ url: (field.value as string) || null, name: (attachmentName as string) || null }}
                onChange={(file) => {
                  field.onChange(file.url ?? '')
                  setValue('attachmentName', file.name ?? '')
                }}
              />
            )}
          />
        </Field>
      </FormSection>
      <FormActions>
        <Button
          type="button"
          variant="outline"
          onClick={() => navigate({ to: '/admin/circulars/$id', params: { id: String(circular.id) } })}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save changes
        </Button>
      </FormActions>
    </form>
  )
}

import { useState } from 'react'
import { api } from '#/lib/api-client'
import { serviceRequestSchema } from '#/lib/schemas'
import { CONTACT_CORRECTION_FIELDS, correctedEmailSchema, correctedPhoneSchema } from '#/lib/contact-correction'
import { Field } from '#/components/admin/form'
import { FormDialog } from '#/components/admin/form-dialog'
import { FileField } from '#/components/admin/file-upload'
import { useSave } from '#/components/admin/mutations'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'

export function ContactCorrectionDialog({
  phone,
  email,
  onClose,
}: {
  phone: string | null
  email: string | null
  onClose: () => void
}) {
  const [field, setField] = useState<string>('Phone number')
  const [value, setValue] = useState('')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<{ url: string | null; name: string | null }>({ url: null, name: null })
  const [error, setError] = useState<string | null>(null)
  const current = field === 'Phone number' ? phone : email
  const save = useSave((data: unknown) => api.post('/portal/requests', data), {
    invalidate: ['portal'],
    success: 'Correction request sent for verification. Your contact details are unchanged.',
    onDone: onClose,
    onError: setError,
  })
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Request a contact correction"
      description="HR will verify your identity and supporting evidence before updating your record. Track the request in Helpdesk & Support."
      submitLabel="Send correction request"
      busy={save.isPending}
      error={error}
      onSubmit={(event) => {
        event.preventDefault()
        const proposed = (field === 'Phone number' ? correctedPhoneSchema : correctedEmailSchema).safeParse(value)
        if (!proposed.success) {
          setError(proposed.error.issues[0]!.message)
          return
        }
        const parsed = serviceRequestSchema.safeParse({
          category: 'DATA_CORRECTION',
          title: `Correct my ${field.toLowerCase()}`,
          description,
          dataField: field,
          currentValue: current ?? '',
          correctValue: proposed.data,
          attachment: file.url,
          attachmentName: file.name,
        })
        if (!parsed.success) {
          setError(parsed.error.issues[0]!.message)
          return
        }
        setError(null)
        save.mutate(parsed.data)
      }}
    >
      <Field label="What needs correcting" className="sm:col-span-2">
        <NativeSelect
          value={field}
          onChange={(e) => {
            setField(e.target.value)
            setValue('')
            setError(null)
          }}
        >
          {CONTACT_CORRECTION_FIELDS.map((label) => (
            <option key={label}>{label}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Current HR record">
        <Input value={current ?? ''} readOnly placeholder="Not provided" />
      </Field>
      <Field label="Correct value" required>
        <Input
          type={field === 'Phone number' ? 'tel' : 'email'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      <Field label="Reason for correction" required className="sm:col-span-2">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </Field>
      <Field
        label="Supporting evidence"
        required
        hint="Attach a document or screenshot for HR to review. HR may contact you to verify the change."
        className="sm:col-span-2"
      >
        <FileField endpoint="/portal/files" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" value={file} onChange={setFile} />
      </Field>
    </FormDialog>
  )
}

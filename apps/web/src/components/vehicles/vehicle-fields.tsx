// The vehicle registration fields shared by HR (Admin → Vehicles) and staff (portal → Vehicles).
import type { UseFormRegister } from 'react-hook-form'
import type { z } from 'zod'
import type { vehicleSchema } from '#/lib/schemas'
import { VEHICLE_TYPES, VEHICLE_TYPE_LABELS } from '#/lib/vehicles'
import { Input, NativeSelect, Textarea } from '#/components/ui/input'
import { Field } from '#/components/admin/form'

type VIn = z.input<typeof vehicleSchema>

/** The registration fields staff and HR share. */
export function VehicleFields({ register, errors }: { register: UseFormRegister<VIn>; errors: Record<string, any> }) {
  return (
    <>
      <Field label="Type of vehicle" required error={errors.vehicleType?.message}>
        <NativeSelect {...register('vehicleType')}>
          {VEHICLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {VEHICLE_TYPE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Number plate" required error={errors.plateNo?.message}>
        <Input {...register('plateNo')} className="font-mono uppercase" placeholder="GR 1234-22" />
      </Field>
      <Field label="Make" required error={errors.make?.message}>
        <Input {...register('make')} placeholder="Toyota" />
      </Field>
      <Field label="Model" error={errors.model?.message}>
        <Input {...register('model')} placeholder="Corolla" />
      </Field>
      <Field label="Engine capacity" error={errors.engineCapacity?.message}>
        <Input {...register('engineCapacity')} placeholder="1800 cc" />
      </Field>
      <Field label="Chassis number" error={errors.chassisNo?.message}>
        <Input {...register('chassisNo')} className="font-mono uppercase" />
      </Field>
      <Field label="Colour" error={errors.color?.message}>
        <Input {...register('color')} placeholder="Silver" />
      </Field>
      <Field label="Registration date (DVLA)" error={errors.registrationDate?.message}>
        <Input type="date" {...register('registrationDate')} />
      </Field>
      <Field label="Name on the vehicle documents" required error={errors.ownerName?.message} className="sm:col-span-2">
        <Input {...register('ownerName')} />
      </Field>
      <Field label="Description" error={errors.description?.message} className="sm:col-span-2">
        <Textarea rows={2} {...register('description')} placeholder="Anything that helps identify it, e.g. tinted windows, roof rack" />
      </Field>
    </>
  )
}


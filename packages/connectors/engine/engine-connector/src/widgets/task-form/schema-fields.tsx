import { Field, Input, SegmentedControl } from "@miragon/pulse-ui"

import { useT } from "../../messages/use-t.js"
import type { TaskFormField, TaskFormSchema } from "../../view-models.js"
import { isRequired } from "./values.js"

interface FieldProps {
  field: TaskFormField
  value: string
  onChange: (value: string) => void
}

/**
 * What a field takes: one of its suggested values or a Boolean's yes or no as a radio group, whose
 * checked value a screen reader reads (F111), else its text. A value shows its name and submits its
 * id, which the engine checks an enum against (#574). A read-only field is shown, disabled.
 */
function FieldControl({ field, value, onChange }: FieldProps) {
  const t = useT()
  const label = field.label ?? field.name
  const disabled = field.readonly === true
  const suggested = field.suggestedValues ?? []
  if (suggested.length > 0 || field.type === "Boolean") {
    // The engine still gets "true"/"false" for a Boolean, words on screen.
    const options =
      suggested.length > 0
        ? suggested.map((option) => ({ value: option.id, label: option.name }))
        : [
            { value: "true", label: t("value.yes") },
            { value: "false", label: t("value.no") },
          ]
    return (
      <SegmentedControl<string>
        ariaLabel={label}
        options={options}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="self-start"
      />
    )
  }
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // ISO 8601, converted to the engine's date format server-side.
      placeholder={field.type === "Date" ? "YYYY-MM-DD" : undefined}
      disabled={disabled}
    />
  )
}

/**
 * A field of the form as the kit's `Field`: its label, its type and whether it is required as the
 * hint read with it, and what the form refuses at it, the control `aria-invalid` meanwhile.
 */
function FieldRow({ error, ...props }: FieldProps & { error: string | undefined }) {
  const t = useT()
  const { field } = props
  const hint = [field.type, isRequired(field) ? t("taskForm.required") : undefined]
    .filter((part) => part !== undefined)
    .join(" · ")
  return (
    <Field label={field.label ?? field.name} hint={hint || undefined} error={error}>
      <FieldControl {...props} />
    </Field>
  )
}

/** The form's fields: the read-only ones first, under a rule the ones to fill in. */
export function SchemaFields({
  schema,
  values,
  errors,
  onChange,
}: {
  schema: TaskFormSchema
  values: Record<string, string>
  errors: Readonly<Record<string, string>>
  onChange: (name: string, value: string) => void
}) {
  const editableFields = schema.fields.filter((f) => !f.readonly)
  const readonlyFields = schema.fields.filter((f) => f.readonly)
  return (
    <>
      {readonlyFields.length > 0 && (
        <div className="flex flex-col gap-2">
          {readonlyFields.map((field) => (
            <FieldRow
              key={field.name}
              field={field}
              value={values[field.name] ?? ""}
              error={undefined}
              onChange={() => undefined}
            />
          ))}
        </div>
      )}
      {readonlyFields.length > 0 && editableFields.length > 0 && <hr className="border-border" />}
      {editableFields.map((field) => (
        <FieldRow
          key={field.name}
          field={field}
          value={values[field.name] ?? ""}
          error={errors[field.name]}
          onChange={(v) => onChange(field.name, v)}
        />
      ))}
    </>
  )
}

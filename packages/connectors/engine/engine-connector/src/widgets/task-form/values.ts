import type { T } from "../../messages/use-t.js"
import type { TaskFormField, TaskFormSchema } from "../../view-models.js"
import { coerceValue, isBeyondLong, LONG_BOUNDS } from "../lib/coerce-value.js"
import type { CompleteTaskArgs } from "../lib/complete-task.js"

/** A variable the operator adds by hand, beside the form's fields. */
export interface ManualEntry {
  id: string
  name: string
  value: string
  type: string
}

type Variables = CompleteTaskArgs["variables"]

/**
 * What the form refuses, worded, at the control it marks (F111, #696): a field's by its name, an
 * entry's by its id and its part, its name or its value.
 */
export interface FormErrors {
  readonly fields: Readonly<Record<string, string>>
  readonly entries: Readonly<Record<string, { readonly name?: string; readonly value?: string }>>
}

/** The variables a completion sends, or every entry the form cannot take, each worded. */
type Collected = { variables: Variables; errors: null } | { errors: FormErrors }

/** Why the form refuses a value its type does not take: a Long beyond its range names the range. */
function refusal(t: T, name: string, { raw, type }: { raw: string; type?: string }): string {
  return isBeyondLong(raw, type)
    ? t("taskForm.errorBeyondLong", { name, ...LONG_BOUNDS })
    : t("taskForm.errorInvalid", { name, type: type ?? "value" })
}

export function isRequired(field: TaskFormField): boolean {
  if (field.required === true) return true
  if (field.required === false) return false
  return false
}

/** A field's value as the form's control holds it: its text, a JSON value as its JSON. */
function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return value
  if (typeof value === "boolean" || typeof value === "number" || typeof value === "bigint") {
    return String(value)
  }
  return JSON.stringify(value)
}

export function initialFieldValues(schema: TaskFormSchema): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of schema.fields) {
    if (field.defaultValue !== undefined) {
      values[field.name] = stringifyValue(field.defaultValue)
    } else {
      values[field.name] = ""
    }
  }
  return values
}

/**
 * The fields to fill in: one left empty is not sent, unless it is required, which the form refuses
 * at it, as a value its type refuses.
 */
function fieldVariables(
  t: T,
  fields: readonly TaskFormField[],
  values: Record<string, string>,
): { variables: Variables; errors: Record<string, string> } {
  const variables: Variables = {}
  const errors: Record<string, string> = {}
  for (const field of fields) {
    if (field.readonly) continue
    const raw = values[field.name]
    if (raw === undefined || raw === "") {
      if (isRequired(field)) errors[field.name] = t("taskForm.errorRequired", { name: field.name })
      continue
    }
    const coerced = coerceValue(raw, field.type)
    if (coerced === undefined) {
      errors[field.name] = refusal(t, field.name, { raw, type: field.type })
      continue
    }
    variables[field.name] = { value: coerced, type: field.type ?? "String" }
  }
  return { variables, errors }
}

/** Why the form cannot take an entry added by hand, at its name or its value; none where it can. */
function entryError(
  t: T,
  entry: ManualEntry,
  { fields, taken }: { fields: ReadonlySet<string>; taken: ReadonlySet<string> },
): { name?: string; value?: string } | null {
  const name = entry.name.trim()
  if (!name) return { name: t("taskForm.errorEntryName") }
  if (fields.has(name)) return { name: t("taskForm.errorEntryField", { name }) }
  if (taken.has(name)) return { name: t("taskForm.errorEntryTwice", { name }) }
  if (entry.value === "") return { value: t("taskForm.errorEntryValue", { name }) }
  if (coerceValue(entry.value, entry.type) === undefined) {
    return { value: refusal(t, name, { raw: entry.value, type: entry.type }) }
  }
  return null
}

/**
 * The variables added by hand: each is sent, or the form refuses it in words, never leaves it out
 * (one without a name or a value, a name a field of the form or a variable above already has, a
 * value its type refuses). A field's name is the field's: an entry by hand never replaces it.
 */
function manualVariables(
  t: T,
  entries: readonly ManualEntry[],
  fieldNames: readonly string[],
): { variables: Variables; errors: FormErrors["entries"] } {
  const variables: Variables = {}
  const errors: Record<string, { name?: string; value?: string }> = {}
  const fields = new Set(fieldNames)
  const taken = new Set<string>()
  for (const entry of entries) {
    const error = entryError(t, entry, { fields, taken })
    const name = entry.name.trim()
    if (name) taken.add(name)
    if (error) {
      errors[entry.id] = error
      continue
    }
    variables[name] = { value: coerceValue(entry.value, entry.type), type: entry.type }
  }
  return { variables, errors }
}

/**
 * What a completion sends: the form's fields and the variables added by hand, each under a name of
 * its own; or every entry, a field or one added by hand, the form cannot take.
 */
export function collectVariables(
  t: T,
  schema: TaskFormSchema,
  values: Record<string, string>,
  entries: readonly ManualEntry[],
): Collected {
  const fields = fieldVariables(t, schema.fields, values)
  const manual = manualVariables(
    t,
    entries,
    schema.fields.map((field) => field.name),
  )
  if (Object.keys(fields.errors).length > 0 || Object.keys(manual.errors).length > 0) {
    return { errors: { fields: fields.errors, entries: manual.errors } }
  }
  return { variables: { ...fields.variables, ...manual.variables }, errors: null }
}

import { useId } from "react"
import { Button, Field, formatNumber, Icon, Input, NativeSelect } from "@miragon/pulse-ui"
import { X } from "lucide-react"

import { useT } from "../../messages/use-t.js"
import type { FormErrors, ManualEntry } from "./values.js"

const TYPE_OPTIONS = ["String", "Boolean", "Long", "Double", "Date", "Json"]

/** An added variable's head: its place among them, which names its group, and its remove button. */
function EntryHead({ id, place, onRemove }: { id: string; place: string; onRemove: () => void }) {
  const t = useT()
  return (
    <div className="flex items-center justify-between gap-2">
      <span id={id} className="text-dense text-muted-foreground font-semibold">
        {t("taskForm.entry", { number: place })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-label={t("taskForm.removeEntry", { number: place })}
        onClick={onRemove}
      >
        <Icon icon={X} />
      </Button>
    </div>
  )
}

/**
 * One variable added by hand: a group named by its place among them, its name, type and value
 * each a kit `Field` that says at it what the form refuses (F111), and its remove button.
 */
function ManualEntryRow({
  entry,
  number,
  error,
  onChange,
  onRemove,
}: {
  entry: ManualEntry
  number: number
  error: FormErrors["entries"][string] | undefined
  onChange: (updated: ManualEntry) => void
  onRemove: () => void
}) {
  const t = useT()
  const heading = useId()
  return (
    <div role="group" aria-labelledby={heading} className="flex flex-col gap-1">
      <EntryHead id={heading} place={formatNumber(number)} onRemove={onRemove} />
      <div className="flex flex-wrap items-start gap-2">
        <Field label={t("taskForm.variableName")} error={error?.name} className="min-w-32 flex-1">
          <Input
            value={entry.name}
            onChange={(e) => onChange({ ...entry, name: e.target.value })}
          />
        </Field>
        <Field label={t("taskForm.variableType")}>
          <NativeSelect
            value={entry.type}
            onChange={(e) => onChange({ ...entry, type: e.target.value })}
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t("taskForm.variableValue")} error={error?.value} className="min-w-32 flex-1">
          <Input
            value={entry.value}
            onChange={(e) => onChange({ ...entry, value: e.target.value })}
          />
        </Field>
      </div>
    </div>
  )
}

/** The variables added by hand, each to change or remove, each refused at its own controls. */
export function ManualEntries({
  entries,
  errors,
  onChange,
  onRemove,
}: {
  entries: readonly ManualEntry[]
  errors: FormErrors["entries"]
  onChange: (updated: ManualEntry) => void
  onRemove: (id: string) => void
}) {
  return (
    <>
      {entries.map((entry, index) => (
        <ManualEntryRow
          key={entry.id}
          entry={entry}
          number={index + 1}
          error={errors[entry.id]}
          onChange={onChange}
          onRemove={() => onRemove(entry.id)}
        />
      ))}
    </>
  )
}

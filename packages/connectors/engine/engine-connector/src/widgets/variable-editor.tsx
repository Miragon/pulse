import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { Button, Icon, Input, useResetOnChange } from "@miragon/pulse-ui"
import { X } from "lucide-react"

import type { VariableValue } from "../view-models.js"
import { useT } from "../messages/use-t.js"
import { coerceValue, isBeyondLong, LONG_BOUNDS } from "./lib/coerce-value.js"
import type { EngineAction } from "./lib/engine-action.js"
import { isEnterToSend } from "./lib/enter-sends.js"
import { WriteError } from "./lib/write-error.js"
import { writeFeedback } from "./lib/write-feedback.js"
import type { T } from "../messages/use-t.js"

export interface SetVariableArgs extends Record<string, unknown> {
  processInstanceId: string
  variableName: string
  value: unknown
  type?: string
  valueInfo?: Record<string, unknown>
  engine?: string
}

// A serialized Json/Object string is edited and written back as that very string.
export function editText(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return value
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value)
  }
  return JSON.stringify(value)
}

/** coerceValue passes "" through for untyped/String only: an empty typed entry is no value. */
function parsedEntry(entry: string, type: string | undefined): unknown {
  const typed = type !== undefined && type !== "String"
  return typed && entry === "" ? undefined : coerceValue(entry, type)
}

/**
 * What a row's edit writes with: the engine's write and how an entry becomes it, Camunda 7's by
 * the variable's type (`typedVariableWriter`) or a cluster's as JSON text (#842 S9,
 * `useClusterVariableWriter`). Each says the state of its write per variable.
 */
export interface VariableWriter {
  /** The write runs here: the table shows its edit column only then. */
  readonly allowed: boolean
  /**
   * The write asks first: its dialog, once closed, hands focus on by the one rule of every write
   * (`write-focus.ts`: a row that opens nothing gives it to its table's tab stop), so the edit ends
   * without taking it back itself, which the open dialog would refuse.
   */
  readonly asksFirst: boolean
  /** The text an edit of `variable` starts from. */
  entryOf(variable: VariableValue): string
  /**
   * Runs the write of `entry` to `name`, `onSuccess` after it succeeded; else, writing nothing,
   * answers why `variable` takes no such value.
   */
  save(name: string, entry: string, variable: VariableValue, onSuccess: () => void): string | null
  /** What `name` shows: the value a write saved until fresh data replaces it. */
  shown(name: string, original: VariableValue): VariableValue
  pending(name: string): boolean
  error(name: string): string | null
  errorSaid(name: string): boolean
}

/** Camunda 7's writer: the entry read by the variable's type and written back with it. */
export function typedVariableWriter(
  t: T,
  action: EngineAction<SetVariableArgs, unknown>,
  { instanceId, engine }: { instanceId: string; engine: string | undefined },
): VariableWriter {
  return {
    allowed: action.allowed,
    asksFirst: false,
    entryOf: (variable) => editText(variable.value),
    save(name, entry, variable, onSuccess) {
      const value = parsedEntry(entry, variable.type)
      if (value === undefined) {
        return isBeyondLong(entry, variable.type)
          ? t("instanceSections.beyondLong", LONG_BOUNDS)
          : t("instanceSections.invalidValue", { type: variable.type ?? "String" })
      }
      // An Object is written back with the type name + format it was read with.
      const args = { processInstanceId: instanceId, variableName: name, value, engine }
      action.run(
        { ...args, type: variable.type, valueInfo: variable.valueInfo },
        { feedback: writeFeedback.variable(t, name), onSuccess },
      )
      return null
    },
    shown(name, original) {
      const saved = action.done.get(name)
      return saved ? { ...original, value: saved.args.value } : original
    },
    pending: (name) => action.pending(name),
    error: (name) => action.error(name),
    errorSaid: (name) => action.errorSaid(name),
  }
}

export interface VariableEditProps {
  name: string
  variable: VariableValue
  editable: boolean
  writer: VariableWriter
}

/** What `useVariableEdit` hands its row: the edit's state and what ends it. */
export interface VariableEdit {
  readonly editing: boolean
  readonly entry: string
  readonly error: string | null
  readonly serverError: string | null
  /** The save's toast said its failure aloud already (`errorSaid`). */
  readonly serverErrorSaid: boolean
  readonly saving: boolean
  start: () => void
  stop: () => void
  change: (entry: string) => void
  save: () => void
}

/**
 * A variable's inline edit. Save, the cancel button and Escape end it, and focus goes back to the
 * row's Edit button, which takes the editor's place again: an inline edit ends where it began (the
 * WAI-ARIA APG's grid), so focus never falls to the page (F110, #696); the toast says the outcome.
 * An instance that stops being editable (cancelled, ended, unconfirmed) closes it, focus left
 * alone.
 */
export function useVariableEdit(
  { name, variable, editable, writer }: VariableEditProps,
  /** The row's Edit button, which takes focus back as the edit ends. */
  editButton: RefObject<HTMLButtonElement | null>,
): VariableEdit {
  const [editing, setEditing] = useState(false)
  const [entry, setEntry] = useState("")
  const [error, setError] = useState<string | null>(null)
  // A prior session's failed save must not reappear when the row reopens.
  const [attempted, setAttempted] = useState(false)
  const returnFocus = useRef(false)
  useResetOnChange(editable, () => setEditing(false))
  useLayoutEffect(() => {
    if (editing || !returnFocus.current) return
    returnFocus.current = false
    editButton.current?.focus()
  }, [editing, editButton])
  const stop = () => {
    returnFocus.current = true
    setEditing(false)
  }
  const save = () => {
    const ended = writer.asksFirst ? () => setEditing(false) : stop
    const invalid = writer.save(name, entry, variable, ended)
    setError(invalid)
    if (invalid === null) setAttempted(true)
  }
  return {
    editing,
    entry,
    error,
    serverError: attempted ? writer.error(name) : null,
    serverErrorSaid: writer.errorSaid(name),
    saving: writer.pending(name),
    start: () => {
      setEntry(writer.entryOf(variable))
      setError(null)
      setAttempted(false)
      setEditing(true)
    },
    stop,
    change: (next) => {
      setEntry(next)
      setError(null)
    },
    save,
  }
}

/**
 * The editor in a variable's value cell: the entry, Save and the cancel button, each named by the
 * variable as the row's Edit is (F112), then its error, read with the entry. Save and Enter save
 * without a form, which a host's sandbox may block (`isEnterToSend`).
 */
export function VariableEditor({ name, edit }: { name: string; edit: VariableEdit }) {
  const t = useT()
  const errorId = useId()
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <Input
          className="text-small h-7 font-mono"
          aria-label={t("instanceSections.valueOf", { name })}
          value={edit.entry}
          onChange={(e) => edit.change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") edit.stop()
            if (!isEnterToSend(e) || edit.saving) return
            e.preventDefault()
            edit.save()
          }}
          aria-invalid={edit.error !== null}
          aria-describedby={edit.error ? errorId : undefined}
          autoFocus
        />
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={edit.saving}
          aria-label={t("instanceSections.saveOf", { name })}
          onClick={edit.save}
        >
          {t("instanceSections.save")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          type="button"
          aria-label={t("instanceSections.cancelEditing", { name })}
          onClick={edit.stop}
        >
          <Icon icon={X} />
        </Button>
      </div>
      {edit.error && (
        <p id={errorId} role="alert" className="text-destructive text-small font-sans">
          {edit.error}
        </p>
      )}
      {/* Server-side rejection of a validly-parsed write: without this the
          Save button just re-enables and the row stays silently in edit. */}
      {!edit.error && (
        <WriteError error={edit.serverError} said={edit.serverErrorSaid} className="font-sans" />
      )}
    </div>
  )
}

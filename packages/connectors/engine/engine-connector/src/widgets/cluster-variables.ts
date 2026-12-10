import { useState } from "react"
import { useResetOnChange } from "@miragon/pulse-ui"

import { useT, type T } from "../messages/use-t.js"
import { ENGINE_CHANGE_VARIABLE } from "../tool-names.js"
import type { VariableValue } from "../view-models.js"
import { type ActionConfirmation, type EngineAction, useEngineAction } from "./lib/engine-action.js"
import { engineTargetLines, useEngineEnvironment } from "./lib/engine-context.js"
import { instanceTargetLines, writeFeedback } from "./lib/write-feedback.js"
import { editText, type VariableWriter } from "./variable-editor.js"

/** What the contract's variable change sends (#842 S9): its value as JSON text, every digit kept. */
export interface ChangeVariableArgs extends Record<string, unknown> {
  processInstanceId: string
  variableName: string
  valueJson: string
  engine?: string
}

/** The instance a change lands in, as its confirmation names it. */
export interface ChangeTarget {
  instanceId: string
  businessKey?: string | null
  engine: string | undefined
}

/** A new value's text as the dialog shows it: whole up to a line's worth, else its start. */
const SHOWN_CHARS = 120

/** A value as the cluster holds it, so a fresh read compares with the one a save began from. */
const heldAs = (variable: VariableValue | undefined): string | undefined =>
  variable === undefined ? undefined : (variable.json ?? JSON.stringify(variable.value))

/** Where a change lands: its engine, its instance and its variable, one key for each. */
const placeOf = (engine: string | undefined, instanceId: string, name: string): string =>
  JSON.stringify([engine ?? null, instanceId, name])

/** A saved change shown over the cluster's lists: its value, and the one it was saved over. */
interface Hold {
  readonly name: string
  readonly over: string | undefined
  readonly valueJson: string
}

/**
 * The holds a fresh read of `variables` leaves: those of the instance on screen whose variable it
 * still shows as it was before the save. Any other value ends a hold for good, so a value the
 * process sets back later shows as read.
 */
function heldThrough(
  holds: ReadonlyMap<string, Hold>,
  variables: Record<string, VariableValue>,
  placed: (name: string) => string,
): ReadonlyMap<string, Hold> {
  const kept = [...holds].filter(
    ([key, hold]) => key === placed(hold.name) && heldAs(variables[hold.name]) === hold.over,
  )
  return kept.length === holds.size ? holds : new Map(kept)
}

/** The JSON text an entry writes: a text value stays text, any other takes JSON as typed. */
function valueJsonOf(entry: string, variable: VariableValue): string | undefined {
  if (typeof variable.value === "string" && variable.json === undefined) {
    return JSON.stringify(entry)
  }
  const text = entry.trim()
  try {
    JSON.parse(text)
    return text
  } catch {
    return undefined
  }
}

/** What a saved change shows: its value, its text too where a parse would round it. */
function savedValue(original: VariableValue, valueJson: string): VariableValue {
  const value: unknown = JSON.parse(valueJson)
  const shown = { ...original, value }
  delete shown.json
  return JSON.stringify(value) === valueJson ? shown : { ...shown, json: valueJson }
}

/** The dialog of a change: the variable, its new value, the instance, the engine. */
function confirmationOf(
  t: T,
  { instanceId, businessKey, engine }: ChangeTarget,
  environment: string | null,
  { name, valueJson }: { name: string; valueJson: string },
): ActionConfirmation {
  const value = valueJson.length > SHOWN_CHARS ? `${valueJson.slice(0, SHOWN_CHARS)}…` : valueJson
  return {
    title: t("instanceSections.confirmChangeTitle", { name }),
    description: t("instanceSections.confirmChangeDescription"),
    target: [
      [t("confirmDialog.variable"), name],
      [t("confirmDialog.newValue"), value],
      ...instanceTargetLines(t, instanceId, businessKey),
      ...engineTargetLines(t, engine, environment),
    ],
    confirmLabel: t("instanceSections.confirmChange"),
    keepLabel: t("instanceSections.keepValue"),
  }
}

/**
 * The variable edit of a cluster's instance (#842 S9): the contract's `engine_change_variable`,
 * which asks first (`WRITE_POLICY`). A cluster keeps no type, so a text value is edited as text
 * and any other as JSON, its digits sent as typed. A saved value holds while the cluster's lists,
 * a few seconds behind its writes, still show the value it was saved over, and gives way for good
 * to any other a fresh read shows: the new one once exported, or one the process set since. It
 * holds on its own instance of its own engine alone: the view stays mounted as it opens another
 * (Open caller), and nothing of one instance's writes shows on another.
 */
export function useClusterVariableWriter({
  variables,
  target,
  available,
}: {
  variables: Record<string, VariableValue>
  target: ChangeTarget
  available: boolean
}): { writer: VariableWriter; action: EngineAction<ChangeVariableArgs, unknown> } {
  const t = useT()
  const environment = useEngineEnvironment(target.engine)
  const placed = (name: string) => placeOf(target.engine, target.instanceId, name)
  const instance = placed("")
  const action = useEngineAction<ChangeVariableArgs>({
    tool: ENGINE_CHANGE_VARIABLE,
    engine: target.engine,
    target: (args) => placeOf(args.engine, args.processInstanceId, args.variableName),
    resetOn: instance,
    available,
  })
  const [holds, setHolds] = useState<ReadonlyMap<string, Hold>>(new Map())
  useResetOnChange(instance, () => setHolds(new Map()))
  useResetOnChange(variables, () => setHolds((current) => heldThrough(current, variables, placed)))
  const writer: VariableWriter = {
    allowed: action.allowed,
    asksFirst: true,
    entryOf: (variable) =>
      variable.json ?? (variable.value === null ? "null" : editText(variable.value)),
    save(name, entry, variable, onSuccess) {
      const valueJson = valueJsonOf(entry, variable)
      if (valueJson === undefined) return t("instanceSections.invalidValue", { type: "JSON" })
      const hold: Hold = { name, over: heldAs(variables[name]), valueJson }
      const args = { processInstanceId: target.instanceId, variableName: name, valueJson }
      action.run(
        { ...args, engine: target.engine },
        {
          confirm: confirmationOf(t, target, environment, { name, valueJson }),
          feedback: writeFeedback.clusterVariable(t, name),
          onSuccess: () => {
            setHolds((current) => new Map(current).set(placed(name), hold))
            onSuccess()
          },
        },
      )
      return null
    },
    shown(name, original) {
      const hold = holds.get(placed(name))
      const lagging = hold !== undefined && heldAs(original) === hold.over
      return lagging ? savedValue(original, hold.valueJson) : original
    },
    pending: (name) => action.pending(placed(name)),
    error: (name) => action.error(placed(name)),
    errorSaid: (name) => action.errorSaid(placed(name)),
  }
  return { writer, action }
}

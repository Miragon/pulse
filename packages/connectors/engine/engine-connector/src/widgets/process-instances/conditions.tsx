import type { VariableConditionData } from "../../view-models.js"
import { Button, ConditionChip, TableEmptyState } from "@miragon/pulse-ui"
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useT } from "../../messages/use-t.js"
import { ConditionEntry, operatorWord, type VariableNames } from "./condition-entry.js"

/**
 * The instance list's conditions (#980): the exact business key and the variable conditions, all of
 * which hold, that `engine_open_cockpit` opened the list on or the entry added. The chat's cockpit
 * shows them as chips that remove them, and adds a variable's by its own entry (`ConditionEntry`;
 * the web app's dialog is a screen block of @miragon/pulse-blocks, which stays out of the chat's
 * bundle, D10). A list by either reads
 * as the shared screens' list on every dialect (the feed's `businessKey` and `variables`), so its
 * search matches a whole business key and it does not tell suspended instances apart, as a Camunda
 * 8 cluster's list.
 */

/** The conditions a list asks for, as the feed takes them. */
export interface InstanceConditions {
  readonly businessKey: string | undefined
  readonly variables: readonly VariableConditionData[]
}

/** Whether two lists of conditions ask for the same. */
function sameConditions(a: readonly VariableConditionData[], b: readonly VariableConditionData[]) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The list's conditions, from those the route opened it on: what they ask the feed for, and whether
 * they differ from the opened ones, whose page the route seeded.
 */
export function useInstanceConditions(opened: {
  businessKey?: string | undefined
  variables?: readonly VariableConditionData[] | undefined
}) {
  const [initial] = useState<InstanceConditions>(() => ({
    businessKey: opened.businessKey,
    variables: opened.variables ?? [],
  }))
  const [conditions, setConditions] = useState(initial)
  const { businessKey, variables } = conditions
  return {
    conditions,
    setConditions,
    args: {
      ...(businessKey === undefined ? {} : { businessKey }),
      ...(variables.length === 0 ? {} : { variables }),
    },
    changed: businessKey !== initial.businessKey || !sameConditions(variables, initial.variables),
    /** The list reads as the shared screens' list: a whole business key, no suspension. */
    byConditions: businessKey !== undefined || variables.length > 0,
  }
}

/** Whether `error` is the feed's refusal of the list's conditions: no retry changes it. */
export function isRefusedCondition(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("[REFUSED_CONDITION]")
}

/** A value without `as` that compares as a number or a boolean, as the screen tool takes it. */
const TYPED = /^(?:-?\d+(?:\.\d+)?|true|false)$/

/** A condition on its chip: its name, its operator and its value as it compares, text quoted, null as the word. */
function labelOf(t: ReturnType<typeof useT>, { name, operator, value, as }: VariableConditionData) {
  const symbol = operatorWord(t, operator)
  const quoted = as === "text" || (as === undefined && (operator === "like" || !TYPED.test(value)))
  const shown = quoted ? JSON.stringify(value) : value
  return `${name} ${symbol} ${as === "null" ? "null" : shown}`
}

interface ConditionsBarProps {
  readonly conditions: InstanceConditions
  readonly onConditions: (next: InstanceConditions) => void
  /** The search field, which a business key the list opened on stands in for. */
  readonly search: ReactNode
  /** The variable names the entry offers. */
  readonly names: VariableNames
  /** How many variable conditions the list takes on its engine's dialect. */
  readonly most: number
}

/**
 * The entry's key and the search, or the business key the list opened on in its place (the search
 * matches a whole key there too, so the list names one), then a chip per variable condition. A
 * condition the entry adds takes the focus on its chip; a removed chip hands the focus to the
 * nearest that remains: the next condition's chip, else the one before, else the search or the
 * business key's chip in its place, else (a variable's value in its place) the key.
 */
export function ConditionsBar({
  conditions,
  onConditions,
  search,
  names,
  most,
}: ConditionsBarProps) {
  const t = useT()
  const bar = useRef<HTMLSpanElement>(null)
  // The index of the chip of the condition that went or came, -1 for the business key's.
  const gone = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const at = gone.current
    if (at === undefined || !bar.current) return
    gone.current = undefined
    const chips = bar.current.querySelectorAll<HTMLElement>("[data-condition] button")
    const field = bar.current.querySelector<HTMLElement>("input[type=search], [data-key] button")
    ;(chips[at] ?? chips[at - 1] ?? field ?? bar.current.querySelector("input"))?.focus()
  })
  return (
    <span ref={bar} className="contents">
      <ConditionEntry
        names={names}
        most={most}
        held={conditions.variables.length}
        onAdd={(condition) => {
          gone.current = conditions.variables.length
          onConditions({ ...conditions, variables: [...conditions.variables, condition] })
        }}
        search={conditions.businessKey === undefined && search}
      />
      {conditions.businessKey !== undefined && (
        <span data-key className="contents">
          <ConditionChip
            prefix={t("common.businessKey")}
            label={JSON.stringify(conditions.businessKey)}
            onRemove={() => {
              gone.current = -1
              onConditions({ ...conditions, businessKey: undefined })
            }}
          />
        </span>
      )}
      {conditions.variables.map((condition, at) => (
        <span key={at} data-condition className="contents">
          <ConditionChip
            label={labelOf(t, condition)}
            onRemove={() => {
              gone.current = at
              onConditions({
                ...conditions,
                variables: conditions.variables.filter((_, other) => other !== at),
              })
            }}
          />
        </span>
      ))}
    </span>
  )
}

/**
 * A list whose conditions the engine refused: what happened and the way out, removing the
 * conditions, never the server's raw text.
 */
export function RefusedConditions({ onClear }: { readonly onClear: () => void }) {
  const t = useT()
  return (
    <TableEmptyState
      description={t("processInstances.refusedHint")}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onClear}>
          {t("processInstances.clearConditions")}
        </Button>
      }
    >
      {t("processInstances.refused")}
    </TableEmptyState>
  )
}

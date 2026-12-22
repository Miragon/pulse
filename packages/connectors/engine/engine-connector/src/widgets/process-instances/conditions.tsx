import type { VariableConditionData } from "../../view-models.js"
import { Button, ConditionChip, formatTimestamp, TableEmptyState } from "@miragon/pulse-ui"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { useT } from "../../messages/use-t.js"
import { useNav } from "../navigation.js"
import type { InstancesScope } from "./list-parts.js"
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

/** The conditions a list asks for, as its route and the feed name them: left out where none holds. */
export interface AskedConditions {
  readonly businessKey?: string | undefined
  readonly variables?: readonly VariableConditionData[] | undefined
}

/** `conditions` without those that hold none. */
function askedOf({ businessKey, variables }: AskedConditions): AskedConditions {
  return {
    ...(businessKey === undefined ? {} : { businessKey }),
    ...(variables?.length ? { variables } : {}),
  }
}

/** Whether `a` and `b` ask for the same instances. */
export function sameConditions(a: AskedConditions, b: AskedConditions): boolean {
  return JSON.stringify(askedOf(a)) === JSON.stringify(askedOf(b))
}

/** Where the focus goes once the conditions changed: the search, else the business key's chip. */
const SEARCH = -1

/**
 * The list's conditions, the route's: a change moves the cockpit to the same list on the new ones,
 * as the jobs' segment does, so the way back from an instance, a page's address and its memo keep
 * those the reader left the list on.
 */
export function useInstanceConditions(scope: InstancesScope, route: AskedConditions) {
  const go = useNav()
  // The index of the chip the focus goes to once the conditions changed, or SEARCH.
  const focusRef = useRef<number | undefined>(undefined)
  const args = askedOf(route)
  const change = (next: AskedConditions, focus: number) => {
    focusRef.current = focus
    go({ type: "process-instances", ...scope, ...askedOf({ ...args, ...next }) })
  }
  return {
    args,
    variables: args.variables ?? [],
    change,
    focusRef,
    /** The way out of a refusal: no variable condition, the focus on the search once it is there. */
    clear: () => change({ variables: [] }, SEARCH),
    /** The list reads as the shared screens' list: a whole business key, no suspension. */
    byConditions: Object.keys(args).length > 0,
  }
}

type ListConditions = ReturnType<typeof useInstanceConditions>

/** Whether `error` is the feed's refusal of the list's conditions: no retry changes it. */
export function isRefusedCondition(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("[REFUSED_CONDITION]")
}

/**
 * A value without `as` that compares as a number or a boolean: the screens' rule
 * (`VariableConditionTypes`), which stays out of the chat's bundle, so a test holds this to it.
 */
const TYPED = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?|true|false)$/

/** A condition's value as it compares: text quoted, a date in the reader's locale, null as the word. */
function valueOf({ operator, value, as }: VariableConditionData): string {
  if (as === "null") return as
  if (as === "date") return formatTimestamp(value)
  const typed = as === undefined ? operator !== "like" && TYPED.test(value) : as !== "text"
  return typed ? value : JSON.stringify(value)
}

/** A condition on its chip: its name, its operator and its value. */
function labelOf(t: ReturnType<typeof useT>, condition: VariableConditionData) {
  return `${condition.name} ${operatorWord(t, condition.operator)} ${valueOf(condition)}`
}

interface ConditionsBarProps {
  readonly conditions: ListConditions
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
 * business key's chip in its place, else (a variable's value in its place) the key. Conditions
 * cleared where the list never showed its bar hand it over once the bar is there, but never take it
 * from where the reader went meanwhile.
 */
export function ConditionsBar({ conditions, search, names, most }: ConditionsBarProps) {
  const t = useT()
  const bar = useRef<HTMLSpanElement>(null)
  const { args, variables, change, focusRef } = conditions
  const { businessKey } = args
  useLayoutEffect(() => {
    const at = focusRef.current
    if (at === undefined || !bar.current) return
    focusRef.current = undefined
    if (document.activeElement !== document.body) return
    const chips = bar.current.querySelectorAll<HTMLElement>("[data-condition] button")
    const field = bar.current.querySelector<HTMLElement>("input[type=search], [data-key] button")
    ;(chips[at] ?? chips[at - 1] ?? field ?? bar.current.querySelector("input"))?.focus()
  })
  return (
    <span ref={bar} className="contents">
      <ConditionEntry
        names={names}
        most={most}
        held={variables.length}
        onAdd={(condition) => change({ variables: [...variables, condition] }, variables.length)}
        search={businessKey === undefined && search}
      />
      {businessKey !== undefined && (
        <span data-key className="contents">
          <ConditionChip
            prefix={t("common.businessKey")}
            label={JSON.stringify(businessKey)}
            onRemove={() => change({ businessKey: undefined }, SEARCH)}
          />
        </span>
      )}
      {variables.map((condition, at) => (
        <span key={at} data-condition className="contents">
          <ConditionChip
            label={labelOf(t, condition)}
            onRemove={() => change({ variables: variables.filter((_, other) => other !== at) }, at)}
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

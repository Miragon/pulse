import type { ListTableColumn } from "@miragon/pulse-widget-shell/widgets"
import type { ListTenant } from "../../view-models.js"
import type { ProcessInstancesFilters } from "../../feed-contracts.js"
import type { T } from "../../messages/use-t.js"
import type { InstanceChip } from "./hand-offs.js"
import { CHIP_INCIDENTS, CHIP_SUSPENDED } from "./counts.js"

/** Type-only import, so no runtime zod in the widget bundle. */
type InstancesFilterArgs = Partial<ProcessInstancesFilters> & {
  engine: string
  processDefinitionKey?: string
}

/**
 * The route's scope: a key's instances, narrowed to the runs in one tenant (null: none) where a
 * process whose key holds others opened them.
 */
export interface InstancesScope {
  processDefinitionKey?: string | undefined
  onlyTenant?: ListTenant | undefined
}

/**
 * Server-side filters, so the scope and the search cover the whole result set, not the loaded
 * page. The route's engine and process scope every page, never the default engine. The feed maps
 * `false` onto its complement, so the Suspended scope sends `suspended: true` alone.
 */
export function instancesFilterArgs(
  engine: string,
  { processDefinitionKey, onlyTenant }: InstancesScope,
  activeChip: InstanceChip,
): InstancesFilterArgs {
  // No definition scope: the engine-wide list the overview KPI drills into.
  const args: InstancesFilterArgs = { engine }
  if (processDefinitionKey) args.processDefinitionKey = processDefinitionKey
  if (processDefinitionKey && onlyTenant !== undefined) args.onlyTenant = onlyTenant
  if (activeChip === CHIP_SUSPENDED) args.suspended = true
  if (activeChip === CHIP_INCIDENTS) args.withIncidents = true
  return args
}

/** The list's columns: the version where it lists one process, else the process. */
export function instanceColumns(t: T, scoped: boolean, actions: boolean): ListTableColumn[] {
  return [
    // The instance whole while there is room; the process gives way first.
    { label: t("processInstances.colBusinessKey"), fit: true },
    // The state and an open incident on one line in one column, right after the ids as the
    // webview has it, so a narrow chat that scrolls the table sideways still shows it.
    { label: t("processInstances.colState") },
    // The version as narrow as its chip; the process's name takes the room it needs.
    scoped
      ? { label: t("processInstances.colVersion"), fit: true }
      : { label: t("processInstances.colProcess") },
    // When it started, as the webview's list and a board's: a time on the clock, right-aligned in
    // tabular figures. Below 40rem the ids, the state and the process keep the room.
    { label: t("processInstances.colStarted"), align: "right", fit: true, hideBelow: "sm" },
    // Pinned from 40rem up only, as in the incident tables: in a narrower region the actions
    // scroll with the row, so they never cover the instance or its state. Only while a row of the
    // page has one: the row itself opens the instance.
    ...(actions
      ? [
          {
            label: t("processInstances.colActions"),
            align: "right" as const,
            sticky: "sm" as const,
          },
        ]
      : []),
  ]
}

import type { ListedEngines } from "../engine-list.js"
import { sectionsOf, type NavSection } from "./nav-sections.js"

/**
 * An engine as the navigation shows it: its sections, else on boards only (a dialect the page has
 * no screen of), or refused.
 */
export interface NavEngine {
  readonly id: string
  readonly kind: "sections" | "boardsOnly" | "refused"
  readonly sections: readonly NavSection[]
}

/** The engines of one environment, in the order the list names them. */
export interface NavEnvironment {
  readonly id: string
  readonly engines: NavEngine[]
}

/** The environment the server groups an engine in without one. */
export const DEFAULT_ENVIRONMENT = "default"

/**
 * The engines by environment, first appearance first, the refused profiles after the engines as
 * the list names them: an engine whose dialect has sections on the web (Camunda 7's and Camunda
 * 8's) opens them, one of a dialect the page does not know shows on boards only.
 */
export function environmentsOf(list: ListedEngines): NavEnvironment[] {
  const groups = new Map<string, NavEngine[]>()
  const add = (environment: string | undefined, engine: NavEngine) => {
    const id = environment ?? DEFAULT_ENVIRONMENT
    groups.set(id, [...(groups.get(id) ?? []), engine])
  }
  for (const { id, environment, dialect } of list.engines ?? []) {
    const sections = sectionsOf(dialect)
    const kind = sections.length > 0 ? "sections" : "boardsOnly"
    add(environment, { id, kind, sections })
  }
  for (const { id, environment } of list.refused ?? []) {
    add(environment, { id, kind: "refused", sections: [] })
  }
  return [...groups].map(([id, engines]) => ({ id, engines }))
}

/**
 * The engines whose navigation opens `section`, in the navigation's order (by environment, first
 * appearance first): the incident screen's Engine filter offers those with Incidents (#671 S7b).
 */
export function enginesWith(list: ListedEngines | undefined, section: NavSection): string[] {
  if (list === undefined) return []
  return environmentsOf(list)
    .flatMap(({ engines }) => engines)
    .filter(({ sections }) => sections.includes(section))
    .map(({ id }) => id)
}

import { createContext, useContext } from "react"
import type { CockpitView, ListTenant, VariableConditionData } from "../view-models.js"

// The cockpit binds this to its client-side router, so a drill navigates without an LLM round-trip.
export type NavIntent =
  | { type: "overview" }
  | { type: "incidents" }
  | ({
      type: "cluster-detail"
      activityId: string
      incidentType: string
      messageSignature?: string
    } & Labelled)
  | ({ type: "process-detail" } & ProcessRef & Labelled)
  | {
      type: "process-instances"
      processDefinitionKey?: string
      onlyTenant?: ListTenant
      /** The conditions the list keeps in its place (#980), so Back shows it as it was left. */
      businessKey?: string
      variables?: readonly VariableConditionData[]
    }
  | ({ type: "process-incidents" } & ProcessRef & Labelled)
  | ({
      type: "instance-detail"
      processInstanceId: string
      /** The root incident in focus: a Camunda 8 cluster's incident opens here (`incidentPlaceOf`). */
      incidentId?: string
    } & Labelled)
  | ({ type: "incident-detail"; incidentId: string } & Labelled)
  | { type: "jobs"; processDefinitionKey?: string; onlyTenant?: ListTenant; failedOnly?: boolean }
  // A board's tile: a route of one of the board's engines, which the cockpit then shows.
  | { type: "board-target"; engine: string; view: CockpitView }

// #322 U13: the breadcrumb name; without one the drill shows the id.
interface Labelled {
  label?: string
}

/**
 * A process: its key, and its tenant where the drill knows one (a process without a tenant names
 * none); without one the process route reads the process the key names (`ProcessTenants`).
 */
interface ProcessRef {
  processDefinitionKey: string
  tenantId?: string
}

export type OnNavigate = (intent: NavIntent) => void

// Every widget renders inside the cockpit, so the router is always there; widgets call `useNav()`
// instead of threading an `onNavigate` prop.
const NavContext = createContext<OnNavigate | null>(null)
export const NavProvider = NavContext.Provider

function navigationOutsideCockpit(): never {
  throw new Error("Navigation needs the cockpit's NavProvider.")
}

/** The cockpit's router. Outside it a drill throws: a silent no-op would hide a bug. */
export function useNav(): OnNavigate {
  return useContext(NavContext) ?? navigationOutsideCockpit
}

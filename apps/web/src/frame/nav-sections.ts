import { ALL_INCIDENTS_VIEW } from "../router/incidents-address.js"
import type { Place } from "../router/routes.js"

/**
 * A section of an engine the side navigation offers: the page's own engine screen (its processes,
 * at the engine's own address, which the cockpit's overview had until the page claimed it), its
 * incident screen narrowed to the engine (at the place of the cockpit's incidents, which the page
 * claims since #671 S7b), and the cockpit's head section the page shows embedded (its jobs), which
 * the cockpit leaves to the page on a page with chrome of its own.
 */
export type NavSection = "processes" | "incidents" | "jobs"

/** A dialect `engine_list_engines` names an engine of. */
export type NavDialect = "c7" | "c8"

/**
 * The sections the navigation opens under an engine, per dialect, in the head's order: what the
 * page shows of each dialect on the web, its own screens first, then the cockpit's routes it
 * serves. The page's screens serve every dialect (an engine's processes, a process, an instance
 * and an incident under it, its incidents by process and cause: the screen feeds read the engine
 * contract), so Camunda 8 opens its processes and its incidents too; of the cockpit's routes the
 * page embeds, the jobs (#841 J4, those without retries at `?failed=true` too) read either
 * dialect (`ROUTE_DIALECTS`). `test/nav-sections.test.tsx` holds this table to the routes
 * `engine_open_cockpit` offers each dialect alone, to the dialects of the screen feeds, and to the
 * sections the cockpit's head shows an engine of each dialect, rendered, so no head section a
 * dialect serves goes missing and none it does not is offered.
 */
export const NAV_SECTIONS: Readonly<Record<NavDialect, readonly NavSection[]>> = {
  c7: ["processes", "incidents", "jobs"],
  c8: ["processes", "incidents", "jobs"],
}

/**
 * Whether the page finds an incident of a dialect's engine by its id alone (a drill of the cockpit
 * to one, its address in the cockpit's query): through the cockpit's incident view
 * (`incident-detail`), whose feed reads Camunda 7's, and which `engine_open_cockpit` opens at the
 * instance that holds a Camunda 8 cluster's (#767 C7, `INCIDENT_AT_INSTANCE`). Held by `test/nav-sections.test.tsx` to
 * the views `engine_open_cockpit` offers each dialect alone.
 */
export const INCIDENT_BY_ID: Readonly<Record<NavDialect, boolean>> = { c7: true, c8: true }

/**
 * Whether the page finds an incident of a dialect's engine by its id through the cockpit's start of
 * its incident view, which opens at the instance that holds it, the incident in focus, rather than
 * through the incident view's feed (`engine_incident_detail_data`), which reads Camunda 7's alone.
 * Held by `test/nav-sections.test.tsx` to the dialects the server offers that view without its
 * feed.
 */
export const INCIDENT_AT_INSTANCE: Readonly<Record<NavDialect, boolean>> = { c7: false, c8: true }

/**
 * The cockpit's view whose place each section opens: the engine screen at the overview's place
 * (the engine's own address), the others at their own.
 */
export const SECTION_VIEWS: Readonly<Record<NavSection, string>> = {
  processes: "overview",
  incidents: "incidents",
  jobs: "jobs",
}

/** Whether `dialect` names a dialect the page knows. */
function known(dialect: string | undefined): dialect is NavDialect {
  return dialect !== undefined && Object.hasOwn(NAV_SECTIONS, dialect)
}

/** The sections of an engine of `dialect`; none for a dialect the page does not know. */
export function sectionsOf(dialect: string | undefined): readonly NavSection[] {
  return known(dialect) ? NAV_SECTIONS[dialect] : []
}

/** Whether the page finds an incident of an engine of `dialect` by its id; not for an unknown one. */
export function incidentByIdOf(dialect: string | undefined): boolean {
  return known(dialect) && INCIDENT_BY_ID[dialect]
}

/**
 * Whether the page finds an incident of an engine of `dialect` at the instance the cockpit opens it
 * at (`INCIDENT_AT_INSTANCE`); not for an unknown one, which the incident view's feed reads.
 */
export function incidentAtInstanceOf(dialect: string | undefined): boolean {
  return known(dialect) && INCIDENT_AT_INSTANCE[dialect]
}

/** The place a section of `engine` opens. */
export function placeOfSection(section: NavSection, engine: string): Place {
  return { view: SECTION_VIEWS[section], engine }
}

/**
 * The section `place` is the page of: the engine screen at the engine's own address, a head
 * section's own view, never a drill (the jobs of one process are one), which the navigation then
 * marks current. The incidents are the incident screen narrowed to one engine at the engine's
 * incidents, whatever it is narrowed to besides (a process, a cause: #671 S7b reads each as the
 * section's place), or across engines (`/app/incidents`, whatever its filter), which names no
 * engine, so no engine's section is current there; the entry under Start is (`allIncidentsAt`).
 */
export function sectionAt(place: Place): NavSection | undefined {
  const { view, processDefinitionKey } = place
  if (view === ALL_INCIDENTS_VIEW) return "incidents"
  if (view === "overview") return "processes"
  if (view === "incidents") return view
  return view === "jobs" && processDefinitionKey === undefined ? "jobs" : undefined
}

/**
 * Whether `place` is the incident screen over every engine (`/app/incidents`, whatever it is
 * narrowed to), the page's own place, which decides whether the navigation's entry Incidents under
 * Start is current (D10's point 1, #671 I4); never a place of the cockpit's, not even its incidents
 * without an engine (`/app/cockpit?view=incidents`), which that entry does not open.
 */
export function allIncidentsAt(place: Place): boolean {
  return place.view === ALL_INCIDENTS_VIEW
}

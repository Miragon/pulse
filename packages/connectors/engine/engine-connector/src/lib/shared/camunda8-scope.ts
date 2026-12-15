import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_CANCEL_PROCESS_INSTANCE,
  ENGINE_CHANGE_VARIABLE,
  ENGINE_FORMAT_INCIDENT_ISSUE,
  ENGINE_GET_BOARD,
  ENGINE_GET_PROCESS_DEFINITION_XML,
  ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
  ENGINE_GET_SCREEN,
  ENGINE_INSPECT_PROCESS_INSTANCE,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_STATS,
  ENGINE_RETRY_INCIDENT,
  ENGINE_STATUS,
} from "../../tool-names.js"
import type { CockpitSection } from "../../view-models.js"
import { START_DIALECTS } from "../../view-models.dialects.js"
import { ADMIN_ONLY_TOOLS } from "./admin-only-tools.js"

/**
 * What the server reads a Camunda 8 engine with, as the generated texts name it: the module
 * instructions, the refusal ENGINE_DIALECT_NOT_SERVED and the boot's warning about a default; the
 * cockpit's model context of such an engine sends its views. Browser code, so a widget imports it
 * too. The model's tools besides engine_list_engines (which lists the engines and reads none),
 * held to what a server of Camunda 8 engines alone lists by `camunda8-scope.test.ts`, so a tool
 * that comes to serve the dialect fails there until the texts name it; the cockpit's views come
 * from the dialects `engine_open_cockpit` opens each on (`START_DIALECTS`) as they are.
 */
export const CAMUNDA_8_TOOLS: readonly string[] = [
  ENGINE_GET_SCREEN,
  ENGINE_GET_BOARD,
  ENGINE_GET_PROCESS_DEFINITION_XML,
  ENGINE_STATUS,
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_PROCESS_STATS,
  ENGINE_INSPECT_PROCESS_INSTANCE,
  ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
  ENGINE_FORMAT_INCIDENT_ISSUE,
]

/**
 * The model's writes of a Camunda 8 engine, which a server offers only where a cluster's profile
 * says `"readOnly": false` on a server with OAuth and the toolset registers writes (#842 S5), held
 * to what such a server lists by `camunda8-scope.test.ts`.
 */
export const CAMUNDA_8_WRITES: readonly string[] = [
  ENGINE_RETRY_INCIDENT,
  ENGINE_CHANGE_VARIABLE,
  ENGINE_CANCEL_PROCESS_INSTANCE,
]

/** What each write of `CAMUNDA_8_WRITES` does, in its order, as the instructions say it. */
const CAMUNDA_8_WRITE_DEEDS: readonly string[] = [
  "retries an incident",
  "sets a variable",
  "cancels a root instance",
]

/** The writes of `CAMUNDA_8_WRITES` the toolset `toolset` holds: an admin-only one in admin alone. */
export function camunda8WritesIn(toolset: string): readonly string[] {
  return CAMUNDA_8_WRITES.filter((tool) => toolset === "admin" || !ADMIN_ONLY_TOOLS.has(tool))
}

/**
 * The cockpit's views `engine_open_cockpit` opens on a Camunda 8 engine, in the routes' order: those
 * whose mark serves it, and its incident, which opens at its instance (`START_DIALECTS`).
 */
export function camunda8Views(): readonly CockpitSection[] {
  return (Object.keys(START_DIALECTS) as CockpitSection[]).filter((section) =>
    START_DIALECTS[section].includes("c8"),
  )
}

/** "a and b", "a, b and c"; with `or`, "a or b", "a, b or c". */
function listed(words: readonly string[], conjunction = "and"): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} ${conjunction} ${words[words.length - 1] ?? ""}`
}

/**
 * The tools that read `engine` and the tool that shows it: "engine_get_screen, engine_get_board,
 * engine_get_process_definition_xml, engine_status, engine_activity_counts, engine_process_stats,
 * engine_inspect_process_instance, engine_get_process_instance_variables and
 * engine_format_incident_issue read them, engine_open_cockpit shows them (view overview, incidents,
 * cluster-detail, process-detail, process-instances, instance-detail, incident-detail, jobs,
 * history, board or landing)".
 */
export function camunda8Reads(engine: string, pronoun: string): string {
  return (
    `${listed(CAMUNDA_8_TOOLS)} read ${engine}, ${ENGINE_OPEN_COCKPIT} shows ${pronoun} ` +
    `(view ${listed(camunda8Views(), "or")})`
  )
}

/**
 * The writes of `engines` that take them: "engine_retry_incident retries an incident and
 * engine_change_variable sets a variable of those whose profile says readOnly false".
 */
export function camunda8Writes(engines: string, toolset: string): string {
  const deeds = camunda8WritesIn(toolset).map(
    (tool) => `${tool} ${CAMUNDA_8_WRITE_DEEDS[CAMUNDA_8_WRITES.indexOf(tool)] ?? ""}`,
  )
  return `${listed(deeds)} of ${engines} whose profile says readOnly false`
}

/**
 * What the writes of either dialect answer a Camunda 8 engine the server keeps read-only, where
 * Camunda 7's writes refuse a default as another dialect's: as the default, or named, since a
 * write's enum offers it too (owner decision 2026-12-09): "engine_retry_incident a read-only one,
 * named or not: ENGINE_READ_ONLY" (served-engines.ts, `engineServing`).
 */
export function camunda8WriteRefusal(toolset: string): string {
  return `${listed(camunda8WritesIn(toolset))} a read-only one, named or not: ENGINE_READ_ONLY`
}

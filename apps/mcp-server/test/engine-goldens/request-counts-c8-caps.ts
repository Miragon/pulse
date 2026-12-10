/**
 * What each call of the request-count golden of Camunda 8 (request-counts-c8.golden.test.ts) shows
 * of a cap it crosses, so the golden holds that a cap path ran and says so, not only what it cost:
 * a call whose answer loses a lower bound, an undivided container or a cut keeps its counts and
 * fails here, and so does one that gains one. `capsOf` names the caps an answer shows; `CAPS`
 * holds them for every call that shows one, every other call showing none. payment's charges out
 * of retries in its outage count past 10,000, so every call that counts a process's jobs without
 * retries shows that lower bound (#841 J5), and so does payment's charge counted per element (J6).
 * The default cluster's open user tasks count past 10,000 too, so its task list says so (U6), and
 * so does its status's count of them (U4). The cause list's walk stops at its 1,000 on every first
 * page, so its groups and its heads are lower bounds; shipping's eu raised more in the last hour
 * than that walk holds, and the outage's count at its element passes 10,000 (#671 S5).
 */

type Json = Readonly<Record<string, unknown>>

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** A lower bound's flag: `atLeast`, `incidentCountAtLeast`. */
const LOWER_BOUND = /^(?:atLeast|\w+AtLeast)$/

/** What a value shows of a cap under `key`, if anything. */
function capOf(key: string, value: unknown): string | undefined {
  if (value === true && (LOWER_BOUND.test(key) || key === "undivided" || /\wCut$/.test(key))) {
    return key
  }
  const listed = Array.isArray(value) && value.length > 0
  if (key === "truncated" && (value === true || listed)) return key
  if (key === "cut" && listed) return `cut ${value.join(", ")}`
  if (!isRecord(value)) return undefined
  const { lastHourCount: hour, scannedIncidentCount: scanned } = value
  // A cause's last hour counted by when its incidents rose, past what its scan holds.
  const past = typeof hour === "number" && typeof scanned === "number" && hour > scanned
  return past ? "lastHourCount past scannedIncidentCount" : undefined
}

/**
 * The caps an answer shows, each once and sorted: a lower bound's flag, a container `undivided`, a
 * list cut (`cut`, `variablesCut`) or `truncated`, a cause's last hour counted past its scan.
 */
export function capsOf(text: string): string[] {
  const caps = new Set<string>()
  JSON.parse(text, (key: string, value: unknown) => {
    const cap = capOf(key, value)
    if (cap !== undefined) caps.add(cap)
    return value
  })
  return [...caps].sort()
}

/** The caps each call shows, by its name in the golden; a call not named here shows none. */
export const CAPS: Readonly<Record<string, readonly string[]>> = {
  "engine_activity_counts:outage": ["failedJobsAtLeast"],
  "engine_activity_counts:tenant": ["atLeast", "undivided"],
  "engine_activity_counts:tenants": ["atLeast", "undivided"],
  engine_activity_incidents_data: ["totalCountAtLeast"],
  "engine_activity_incidents_data:tenant": ["totalCountAtLeast"],
  engine_cluster_detail_data: ["incidentCountAtLeast"],
  "engine_cluster_detail_data:unbound": [
    "incidentCountAtLeast",
    "lastHourCount past scannedIncidentCount",
  ],
  engine_cockpit_overview_data: [
    "failedJobsAtLeast",
    "incidentCountAtLeast",
    "totalFailedJobsAtLeast",
    "totalIncidentsAtLeast",
  ],
  // The run's lines, a value the cluster hands out as its preview (#841 M3).
  "engine_get_process_instance_variables:run": ["truncated"],
  engine_get_screen: ["incidentsAtLeast"],
  "engine_get_screen:incidents": ["incidentsAtLeast"],
  "engine_get_screen:instance:run": ["cut path, incidents, waits, variables", "truncated"],
  "engine_get_screen:process:tenant": ["undivided"],
  "engine_get_screen:causes": ["countAtLeast", "incidentsAtLeast"],
  "engine_get_screen:causes-process": ["countAtLeast", "incidentsAtLeast"],
  "engine_get_screen:causes-tenant": ["countAtLeast", "incidentsAtLeast", "lastHourAtLeast"],
  "engine_get_screen:causes-older": ["countAtLeast", "incidentsAtLeast"],
  "engine_get_screen:causes-cause": ["atLeast", "countAtLeast", "incidentsAtLeast"],
  "engine_get_screen:tasks": ["openTasksAtLeast"],
  "engine_get_screen:tasks-later": ["openTasksAtLeast"],
  "engine_history_timeline_data:run": ["totalActivitiesAtLeast"],
  engine_incidents_data: ["incidentCountAtLeast", "totalCountAtLeast"],
  "engine_inspect_process_instance:run": ["truncated"],
  // The default cluster's open jobs and those without retries pass 10,000 (payment's outage); the
  // settlement run's cluster counts its open jobs past it, those without retries exactly.
  engine_jobs_data: ["allCountAtLeast", "failedCountAtLeast", "totalCountAtLeast"],
  "engine_jobs_data:failed": ["allCountAtLeast", "failedCountAtLeast", "totalCountAtLeast"],
  "engine_jobs_data:later": ["allCountAtLeast", "failedCountAtLeast", "totalCountAtLeast"],
  "engine_jobs_data:run": ["allCountAtLeast", "totalCountAtLeast"],
  "engine_instance_detail_data:run": [
    "incidentCountAtLeast",
    "openTaskCountAtLeast",
    "truncated",
    "variablesCut",
  ],
  engine_open_cockpit: [
    "completed24hAtLeast",
    "openRootIncidentsAtLeast",
    "started24hAtLeast",
    "totalFailedJobsAtLeast",
  ],
  "engine_open_cockpit:cluster-detail": ["incidentCountAtLeast"],
  "engine_open_cockpit:incidents": ["openRootIncidentsAtLeast"],
  "engine_open_cockpit:jobs": ["allCountAtLeast", "failedCountAtLeast", "totalCountAtLeast"],
  "engine_open_cockpit:process:outage": ["failedJobsAtLeast", "rootIncidentCountAtLeast"],
  "engine_open_cockpit:process:tenant": ["rootIncidentCountAtLeast"],
  "engine_process_incidents_data:outage": ["failedJobsAtLeast", "incidentCountAtLeast"],
  "engine_process_incidents_data:tenant": ["atLeast", "incidentCountAtLeast", "undivided"],
  "engine_process_stats:outage": ["failedJobsAtLeast", "incidentsAtLeast"],
  "engine_process_stats:tenant": ["incidentsAtLeast"],
  engine_screen_incidents_data: ["incidentsAtLeast"],
  "engine_screen_instance_data:run": ["cut path, incidents, waits, variables", "truncated"],
  engine_screen_processes_data: ["incidentsAtLeast"],
  "engine_screen_processes_data:retired": ["incidentsAtLeast"],
  engine_screen_tasks_data: ["openTasksAtLeast"],
  engine_screen_causes_data: ["countAtLeast", "incidentsAtLeast"],
  engine_status: [
    "failedJobsAtLeast",
    "incidentsAtLeast",
    "openAtLeast",
    "rootIncidentsAtLeast",
    "truncated",
  ],
  "engine_status:keys": [
    "failedJobsAtLeast",
    "incidentsAtLeast",
    "rootIncidentsAtLeast",
    "truncated",
  ],
}

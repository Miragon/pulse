import { NOW } from "./goldens.js"
import { TENANTS } from "./medium-c8-processes.js"
import { MediumCluster } from "./medium-c8-world.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"

/**
 * The calls of the model's incident list narrowed by its filters (#841, slice M5) the request-count
 * goldens of both dialects count (request-counts.golden.test.ts, request-counts-c8.golden.test.ts),
 * each by its name in its golden: one instance's (process-28's order n=6, whose charge failed), a
 * process's at an element by a type, the whole engine's failed charges and their later page after
 * the cursor of the first on the same server, the incidents raised in the clock's last day, and the
 * incident list's feed narrowed alike; on a cluster also a process in its tenant at an element by a
 * type, shipping's call in eu that binds no billing, past 10,000 incidents of its own. A filtered
 * page reads not the engine's processes, while a process's list still reads its process. On
 * Camunda 7 an element's page reads its list and its multi-instance body's, each a request
 * (c7-core's `ElementLists`).
 */

/** The last day before the goldens' clock, its bounds as ISO 8601 with an offset. */
const LAST_DAY = {
  incidentTimestampAfter: new Date(NOW - 86_400_000).toISOString(),
  incidentTimestampBefore: new Date(NOW).toISOString(),
}

/** A call by its name in the golden and its arguments. */
type Call = readonly [string, Record<string, unknown>]

const C7_WORLD = new MediumWorld({ keys: 30 })
const C7_FAILED = instanceIdOf(C7_WORLD.versionsOf("process-28")[0], 6)
const C7_CHARGES = { screen: "incidents", activityId: "charge", incidentType: "failedJob" }

/** The calls on the medium Camunda 7 engine `prod-1`. */
export const C7_INCIDENT_FILTER_CALLS: readonly Call[] = [
  ["engine_get_screen:incidents-instance", { screen: "incidents", processInstanceId: C7_FAILED }],
  ["engine_get_screen:incidents-filtered", { ...C7_CHARGES, processDefinitionKey: "process-28" }],
  ["engine_get_screen:incidents-filtered-later", C7_CHARGES],
  ["engine_get_screen:incidents-window", { screen: "incidents", ...LAST_DAY }],
  ["engine_screen_incidents_data:filtered", { activityId: "charge", incidentType: "failedJob" }],
]

/** The later page of the failed charges, counted after the first page whose cursor it continues. */
export const C7_INCIDENT_FILTER_AFTER_FIRST: Readonly<Record<string, Record<string, unknown>>> = {
  "engine_get_screen:incidents-filtered-later": C7_CHARGES,
}

const CLUSTER = new MediumCluster({ keys: 30, outage: true })
const C8_FAILED = CLUSTER.keyOf({
  version: CLUSTER.versionsOf("process-28")[0],
  n: 6,
  ended: false,
})
const C8_CHARGES = { screen: "incidents", activityId: "charge", incidentType: "JOB_NO_RETRIES" }
const REFUSED_MAILS = { activityId: "notify", incidentType: "UNHANDLED_ERROR_EVENT" }

/** The calls on the medium clusters, `prod-1` and `prod-3` past every cap. */
export const C8_INCIDENT_FILTER_CALLS: readonly Call[] = [
  ["engine_get_screen:incidents-instance", { screen: "incidents", processInstanceId: C8_FAILED }],
  [
    "engine_get_screen:incidents-filtered",
    { screen: "incidents", processDefinitionKey: "process-28", ...REFUSED_MAILS },
  ],
  ["engine_get_screen:incidents-filtered-later", C8_CHARGES],
  [
    "engine_get_screen:incidents-filtered-tenant",
    {
      screen: "incidents",
      engine: "prod-3",
      processDefinitionKey: "shipping",
      tenantId: TENANTS.eu,
      activityId: "callBilling",
      incidentType: "CALLED_ELEMENT_ERROR",
    },
  ],
  ["engine_get_screen:incidents-window", { screen: "incidents", ...LAST_DAY }],
  ["engine_screen_incidents_data:filtered", REFUSED_MAILS],
]

/** The later page of the failed charges, counted after the first page whose cursor it continues. */
export const C8_INCIDENT_FILTER_AFTER_FIRST: Readonly<Record<string, Call>> = {
  "engine_get_screen:incidents-filtered-later": ["engine_get_screen", C8_CHARGES],
}

import { NOW } from "./goldens.js"
import { TENANTS } from "./medium-c8-processes.js"

/**
 * The calls of the model's cause list (#671, slice S5) the request-count goldens of both dialects
 * count (request-counts.golden.test.ts, request-counts-c8.golden.test.ts), each by its name in its
 * golden: the whole engine's, a process's, the incidents raised before two days passed ("Show
 * older"), a cause by its element, type and message, that cause's later page after the cursor of
 * its first on the same server, and the feed; on a cluster also a process in its tenant, shipping's
 * in eu on the capped cluster. Each first page reads the engine screen's processes and its walk of
 * the newest open root incidents (2,000 in pages of 500 on Camunda 7, 1,000 in pages of 100 on a
 * cluster), a cause also its count at its element and type where its walk stopped; a later page
 * reads its walk alone, on Camunda 7 none while the walk of its first page holds it.
 */

/** A call by its name in the golden and its arguments. */
type Call = readonly [string, Record<string, unknown>]

const CAUSES = { screen: "causes" }

/** Raised before two days passed: the older incidents a stopped read leaves out. */
const OLDER = { ...CAUSES, incidentTimestampBefore: new Date(NOW - 2 * 86_400_000).toISOString() }

/** The cards declined at charge on Camunda 7, every process's. */
const C7_CHARGES = {
  ...CAUSES,
  activityId: "charge",
  incidentType: "failedJob",
  messageSignature: "card declined: insufficient funds",
}

/** The calls on the medium Camunda 7 engine `prod-1`. */
export const C7_CAUSE_CALLS: readonly Call[] = [
  ["engine_get_screen:causes", CAUSES],
  ["engine_get_screen:causes-process", { ...CAUSES, processDefinitionKey: "process-28" }],
  ["engine_get_screen:causes-older", OLDER],
  ["engine_get_screen:causes-cause", C7_CHARGES],
  ["engine_get_screen:causes-cause-later", C7_CHARGES],
  ["engine_screen_causes_data", {}],
]

/** The cause's later page, counted after the first page whose cursor it continues. */
export const C7_CAUSE_AFTER_FIRST: Readonly<Record<string, Record<string, unknown>>> = {
  "engine_get_screen:causes-cause-later": C7_CHARGES,
}

/** payment's outage on a cluster: its charges out of retries, the gateway unreachable. */
const C8_OUTAGE = {
  ...CAUSES,
  activityId: "charge",
  incidentType: "JOB_NO_RETRIES",
  messageSignature: "io.grpc.statusruntimeexception: unavailable: card gateway unreachable",
}

/** The calls on the medium clusters, `prod-1` and `prod-3` past every cap. */
export const C8_CAUSE_CALLS: readonly Call[] = [
  ["engine_get_screen:causes", CAUSES],
  ["engine_get_screen:causes-process", { ...CAUSES, processDefinitionKey: "payment" }],
  [
    "engine_get_screen:causes-tenant",
    { ...CAUSES, engine: "prod-3", processDefinitionKey: "shipping", tenantId: TENANTS.eu },
  ],
  ["engine_get_screen:causes-older", OLDER],
  ["engine_get_screen:causes-cause", C8_OUTAGE],
  ["engine_get_screen:causes-cause-later", C8_OUTAGE],
  ["engine_screen_causes_data", {}],
]

/** The outage's later page, counted after the first page whose cursor it continues. */
export const C8_CAUSE_AFTER_FIRST: Readonly<Record<string, Call>> = {
  "engine_get_screen:causes-cause-later": ["engine_get_screen", C8_OUTAGE],
}

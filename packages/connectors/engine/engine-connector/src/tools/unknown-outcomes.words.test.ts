import { describe, expect, it } from "vitest"
import { decodeToolResult, describeError } from "@miragon/pulse-widget-shell/widgets"
import { contractRuntimeOf } from "../lib/engine/engine-runtime.js"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import {
  json,
  type RawRoute,
  reset,
  startRawEngine,
} from "../lib/engine/test-support/raw-engine.js"
import { CAMUNDA_8_WRITES } from "../lib/shared/camunda8-scope.js"
import { providerForEntry } from "../providers/index.js"
import { ENGINE_WIDGET_ACTIONS } from "../tool-names.js"
import { auditedWrites, closing, served } from "./test-support/audited-writes.js"

/**
 * A widget knows a write whose outcome is unknown by the server's English words alone
 * (widget-shell's `describeError`). So every write a widget runs fails here on the server's own
 * wire, and the widget's own reading says that it may have worked: a sentence reworded on one side
 * alone fails, where each side's tests hold their own copy.
 */

auditedWrites()

const MAY_HAVE_WORKED = "It may have worked anyway. Check the current state before you try again."
const KEY = "2251799813685249"
const JOB = "2251799813685260"

interface Write {
  args: Record<string, unknown>
  /** What the engine answers before it, by route. */
  before?: Record<string, unknown>
  sent: string
}

const PI = { processInstanceId: "pi-1" }
const CAMUNDA_7: Record<string, Write> = {
  engine_set_job_retries: {
    args: { jobId: "job-1", retries: 1 },
    sent: "PUT /job/job-1/retries",
  },
  engine_set_external_task_retries: {
    args: { externalTaskId: "ext-1", retries: 1 },
    sent: "PUT /external-task/ext-1/retries",
  },
  engine_resolve_incident: { args: { incidentId: "inc-1" }, sent: "DELETE /incident/inc-1" },
  engine_complete_task: { args: { taskId: "task-1" }, sent: "POST /task/task-1/complete" },
  engine_set_process_instance_variable: {
    args: { ...PI, variableName: "amount", value: 43, type: "Long" },
    sent: "PUT /process-instance/pi-1/variables/amount",
  },
  engine_set_process_instance_suspension: {
    args: { ...PI, suspended: true },
    sent: "PUT /process-instance/pi-1/suspended",
  },
  engine_delete_process_instance: { args: PI, sent: "DELETE /process-instance/pi-1" },
  engine_retry_incident: {
    args: { incidentId: "inc-1" },
    before: {
      "GET /incident/inc-1": { id: "inc-1", incidentType: "failedJob", configuration: "job-1" },
    },
    sent: "PUT /job/job-1/retries",
  },
  engine_change_variable: {
    args: { ...PI, variableName: "amount", valueJson: "43" },
    before: {
      "GET /process-instance/pi-1": { id: "pi-1", ended: false },
      "GET /process-instance/pi-1/variables/amount": { value: 42, type: "Long" },
    },
    sent: "PUT /process-instance/pi-1/variables/amount",
  },
  engine_cancel_process_instance: {
    args: { ...PI, reason: "The order was withdrawn." },
    before: { "GET /process-instance": [] },
    sent: "DELETE /process-instance/pi-1",
  },
}

const TOPOLOGY = { "GET /topology": { gatewayVersion: "8.10.9" } }
const INSTANCE = {
  ...TOPOLOGY,
  [`GET /process-instances/${KEY}`]: {
    processInstanceKey: KEY,
    processDefinitionKey: "2251799813685100",
    processDefinitionId: "order",
    processDefinitionVersion: 2,
    state: "ACTIVE",
    hasIncident: true,
    startDate: "2026-12-08T09:00:00.000Z",
    rootProcessInstanceKey: KEY,
  },
}
const INCIDENT = {
  incidentKey: KEY,
  processInstanceKey: "2251799813685255",
  processDefinitionKey: "2251799813685100",
  processDefinitionId: "order",
  elementId: "Charge",
  errorType: "JOB_NO_RETRIES",
  state: "ACTIVE",
  creationTime: "2026-12-08T09:00:00.000Z",
  jobKey: JOB,
}
const CAMUNDA_8: Record<string, Write> = {
  engine_retry_incident: {
    args: { incidentId: KEY },
    before: { ...TOPOLOGY, [`GET /incidents/${KEY}`]: INCIDENT },
    sent: `PATCH /jobs/${JOB}`,
  },
  engine_change_variable: {
    args: { processInstanceId: KEY, variableName: "amount", valueJson: "43" },
    before: INSTANCE,
    sent: `PUT /element-instances/${KEY}/variables`,
  },
  engine_cancel_process_instance: {
    args: { processInstanceId: KEY, reason: "The order was withdrawn." },
    before: INSTANCE,
    sent: `POST /process-instances/${KEY}/cancellation`,
  },
}

interface Case extends Write {
  flavor: "operaton" | "camunda8"
  name: string
}

/** What a widget says of a write, whose own request the engine answers with `answer`. */
async function hintOf({ flavor, name, args, before = {}, sent }: Case, answer: RawRoute) {
  const answers = Object.entries(before).map(([route, body]): [string, RawRoute] => [
    route,
    (res) => json(res, 200, body),
  ])
  const engine = closing(await startRawEngine({ ...Object.fromEntries(answers), [sent]: answer }))
  const registry = createEngineRegistry(
    [{ id: "prod", baseUrl: engine.baseUrl, flavor, readOnly: false }],
    (entry) => providerForEntry(entry).createClient(entry, { type: "none" }),
    { authenticated: true, contractRuntime: contractRuntimeOf },
  )
  const result = await served(registry)(name, args)
  expect(engine.seen.map(({ method, path }) => `${method} ${path}`)).toContain(sent)
  try {
    decodeToolResult(result)
  } catch (error) {
    return describeError(error, "en").hint
  }
  throw new Error(`${name} did not fail`)
}

/** A cluster's retry writes twice: the job's retries, then the incident's resolution. */
const RESOLUTION: Write = {
  args: { incidentId: KEY },
  before: { ...TOPOLOGY, [`GET /incidents/${KEY}`]: INCIDENT, [`PATCH /jobs/${JOB}`]: {} },
  sent: `POST /incidents/${KEY}/resolution`,
}

const WRITES: Case[] = [
  ...Object.entries(CAMUNDA_7).map(([name, write]) => ({
    flavor: "operaton" as const,
    name,
    ...write,
  })),
  ...Object.entries(CAMUNDA_8).map(([name, write]) => ({
    flavor: "camunda8" as const,
    name,
    ...write,
  })),
  { flavor: "camunda8", name: "engine_retry_incident", ...RESOLUTION },
]

describe("a widget's write, in the server's own words", () => {
  it("has a case for every write a widget runs, on each dialect that takes it", () => {
    expect(Object.keys(CAMUNDA_7).sort()).toEqual([...ENGINE_WIDGET_ACTIONS].sort())
    expect(Object.keys(CAMUNDA_8).sort()).toEqual([...CAMUNDA_8_WRITES].sort())
  })

  it.each(WRITES)(
    "$name ($flavor, $sent) may have worked where a proxy answered 504",
    async (write) => {
      expect(await hintOf(write, (res) => json(res, 504, {}))).toBe(MAY_HAVE_WORKED)
    },
  )

  it.each(WRITES)(
    "$name ($flavor, $sent) may have worked where the connection broke",
    async (write) => {
      expect(await hintOf(write, reset)).toBe(MAY_HAVE_WORKED)
    },
  )

  it.each(WRITES)("$name ($flavor, $sent) did not where the engine refused it", async (write) => {
    const refused = { type: "AuthorizationException", title: "FORBIDDEN", message: "no" }
    expect(await hintOf(write, (res) => json(res, 403, refused))).not.toBe(MAY_HAVE_WORKED)
  })
})

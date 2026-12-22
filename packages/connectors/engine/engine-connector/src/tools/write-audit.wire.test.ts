import { describe, expect, it } from "vitest"
import type { z } from "zod"
import { createServer } from "node:net"
import { FakeEngine as ContractEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { reset, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import type { EngineAuth } from "../engine-provider.js"
import { providerForEntry } from "../providers/index.js"
import { ENGINE_WIDGET_ACTIONS } from "../tool-names.js"
import { registerTools } from "./index.js"
import {
  auditedWrites,
  auditLines,
  closing,
  fakeEngine,
  served,
  TOKEN,
} from "./test-support/audited-writes.js"
import { captureTools, registryFor } from "./test-support/fake-engine.js"
import { RUNTIME_WRITE_CASES } from "./test-support/write-cases.js"
import { OPERATIONS_WRITE_CASES } from "./test-support/write-cases-operations.js"
import { INCIDENT_WRITE_CASES } from "./test-support/write-cases-incidents.js"
import { TASK_WRITE_CASES } from "./test-support/write-cases-tasks.js"

/**
 * The write audit line (S3 of #842) of every engine write, through the registrar and the
 * call-time net: once per call with the engine, the caller, what its tool names of what it acted
 * on and the outcome, never a value; none for a read.
 */

const tools = captureTools((register) => registerTools(register, { allowDeployments: true }))
const CASES = [
  ...RUNTIME_WRITE_CASES,
  ...TASK_WRITE_CASES,
  ...OPERATIONS_WRITE_CASES,
  ...INCIDENT_WRITE_CASES,
]
/** An argument an audit line names, or a list of objects by the members that name an entry. */
type Target = string | { readonly list: string; readonly by: readonly string[] }

/** Each write tool and the arguments its audit line names: a new write names its own here. */
const TARGETS: Record<string, readonly Target[]> = {
  engine_claim_task: ["taskId"],
  engine_complete_external_task: ["externalTaskId", "workerId"],
  engine_complete_task: ["taskId"],
  engine_correlate_message: ["messageName", "processInstanceId", "all"],
  engine_create_deployment: ["deploymentName", "tenantId", { list: "resources", by: ["name"] }],
  engine_delete_process_instance: ["processInstanceId"],
  engine_cancel_process_instance: ["processInstanceId"],
  engine_fetch_and_lock: ["workerId", { list: "topics", by: ["topicName"] }],
  engine_handle_external_task_failure: ["externalTaskId", "workerId"],
  engine_migrate_process_instances_async: [
    "sourceProcessDefinitionId",
    "targetProcessDefinitionId",
    "processInstanceIds",
  ],
  engine_modify_process_instance: [
    "processInstanceId",
    {
      list: "instructions",
      by: ["type", "activityId", "transitionId", "activityInstanceId", "transitionInstanceId"],
    },
  ],
  engine_resolve_incident: ["incidentId"],
  engine_retry_incident: ["incidentId"],
  engine_set_external_task_retries: ["externalTaskId"],
  engine_set_job_retries: ["jobId"],
  engine_set_job_retries_batch: ["jobIds"],
  engine_set_process_instance_suspension: ["processInstanceId"],
  engine_set_process_instance_variable: ["processInstanceId", "variableName"],
  engine_change_variable: ["processInstanceId", "variableName"],
  engine_set_task_assignee: ["taskId"],
  engine_start_process_instance: ["processDefinitionKey"],
  engine_throw_signal: ["name"],
  engine_unclaim_task: ["taskId"],
}

auditedWrites()

/** A shape's field under what makes it optional. */
function bare(schema: z.ZodType): z.ZodType {
  const { type, innerType } = schema.def as { type: string; innerType?: z.ZodType }
  return type === "optional" && innerType ? bare(innerType) : schema
}

/** What a list's field holds; undefined for any other. */
const elementOf = (schema: z.ZodType) => (bare(schema).def as { element?: z.ZodType }).element

/** A shape's field is an id or a name (a string, one of a few), or a list of them. */
const isName = (schema: z.ZodType): boolean =>
  ["string", "enum"].includes((elementOf(schema) ?? bare(schema)).def.type)

/** The fields of `target` in `shape` that hold a text, or a flag where the target is one. */
function namesOnly(target: Target, shape: Record<string, z.ZodType>): boolean {
  if (typeof target === "string") {
    return isName(shape[target]) || bare(shape[target]).def.type === "boolean"
  }
  const entry = (elementOf(shape[target.list]) as z.ZodObject).shape as typeof shape
  return target.by.every((member) => isName(entry[member]))
}

/** What the arguments say of `target`, as an audit line writes it: none, or its one field. */
function fieldOf(target: Target, args: Record<string, unknown>): string[] {
  if (typeof target === "string") {
    const value = args[target]
    return value === undefined ? [] : [`${target}=${JSON.stringify(value)}`]
  }
  const entries = args[target.list] as Record<string, string>[]
  const names = entries.map((entry) =>
    target.by.flatMap((member) => (member in entry ? [entry[member]] : [])).join(" "),
  )
  return [`${target.list}=${JSON.stringify(names)}`]
}

describe("what each engine write's audit line names", () => {
  const configs = [...tools.values()]
  const writes = configs.filter((config) => config.annotations?.readOnlyHint !== true)

  it("names what each write tool acts on by its own declaration: ids, names and flags alone", () => {
    expect(Object.fromEntries(writes.map((c) => [c.name, c.audit?.targets ?? []]))).toEqual(TARGETS)
    for (const { name, inputSchema = {}, audit } of writes) {
      for (const target of audit?.targets ?? []) {
        expect(namesOnly(target, inputSchema), `${name} ${JSON.stringify(target)}`).toBe(true)
      }
    }
    expect(configs.filter((c) => c.annotations?.readOnlyHint === true && c.audit)).toEqual([])
  })

  it("covers the cockpit's writes, which call the same tools", () => {
    for (const action of ENGINE_WIDGET_ACTIONS) expect(Object.keys(TARGETS)).toContain(action)
  })
})

describe.each(CASES)("$toolName leaves one audit line", (writeCase) => {
  it(`${writeCase.title}`, async () => {
    const call = served(registryFor(await fakeEngine(writeCase.routes)))
    const result = await call(writeCase.toolName, writeCase.args)
    expect(result.isError).toBeUndefined()
    const named = TARGETS[writeCase.toolName].flatMap((target) => fieldOf(target, writeCase.args))
    expect(auditLines()).toEqual([
      [`write ${writeCase.toolName} done ref=N engine="fake" caller="alice"`, ...named].join(" "),
    ])
  })
})

/** Written out, what an operator reads of the writes whose engine id says too little. */
const NAMED: [string, Record<string, unknown>, string][] = [
  [
    "engine_change_variable",
    { processInstanceId: "pi-1", variableName: "amount", valueJson: "4711" },
    'processInstanceId="pi-1" variableName="amount"',
  ],
  [
    "engine_correlate_message",
    {
      messageName: "Paid",
      businessKey: "order-4711",
      correlationKeys: { customer: { value: "4711" } },
      processVariables: { iban: { value: "4711" } },
      all: true,
    },
    'messageName="Paid" all=true',
  ],
  [
    "engine_correlate_message",
    { messageName: "Paid", processInstanceId: "pi-1", all: false },
    'messageName="Paid" processInstanceId="pi-1"',
  ],
  ["engine_throw_signal", { name: "Stop", variables: { iban: { value: "4711" } } }, 'name="Stop"'],
  [
    "engine_create_deployment",
    {
      deploymentName: "orders",
      deploymentSource: "4711",
      tenantId: "north",
      resources: [
        { name: "order.bpmn", content: "<definitions id='4711'/>" },
        { name: "price.dmn", content: "<definitions id='4711'/>" },
      ],
    },
    'deploymentName="orders" tenantId="north" resources=["order.bpmn","price.dmn"]',
  ],
  [
    "engine_fetch_and_lock",
    { workerId: "w-1", topics: [{ topicName: "mail", variables: ["iban"] }, { topicName: "sms" }] },
    'workerId="w-1" topics=["mail","sms"]',
  ],
  [
    "engine_handle_external_task_failure",
    { externalTaskId: "ext-1", workerId: "w-1", errorMessage: "iban 4711", retries: 0 },
    'externalTaskId="ext-1" workerId="w-1"',
  ],
  [
    "engine_modify_process_instance",
    {
      processInstanceId: "pi-1",
      instructions: [
        { type: "cancel", activityInstanceId: "ai-1" },
        { type: "startBeforeActivity", activityId: "A2" },
      ],
    },
    'processInstanceId="pi-1" instructions=["cancel ai-1","startBeforeActivity A2"]',
  ],
]

describe("what an engine write's audit line names of what it acted on", () => {
  it.each(NAMED)("%s with %j", async (tool, args, fields) => {
    const amount = {
      "GET /process-instance/pi-1": { body: { id: "pi-1", ended: false } },
      "GET /process-instance/pi-1/variables/amount": { body: { value: 42, type: "Long" } },
    }
    const answer = await served(registryFor(await fakeEngine(amount)))(tool, args)
    expect(answer.isError).toBeUndefined()
    const [line] = auditLines()
    expect(line).toBe(`write ${tool} done ref=N engine="fake" caller="alice" ${fields}`)
    expect(line).not.toContain("4711")
    expect(line).not.toContain("iban")
  })
})

describe("the outcome an engine write's audit line names", () => {
  it("logs no read", async () => {
    const call = served(registryFor(await fakeEngine()))
    await call("engine_list_incidents", {})
    await call("engine_get_activity_instance_tree", { processInstanceId: "pi-1" })
    expect(auditLines()).toEqual([])
  })

  it("logs a write refused before anything was sent as refused, naming its engine", async () => {
    const writable = await fakeEngine()
    const readOnly = await fakeEngine()
    // The default routes to the read-only engine; naming it, as its enum offers, is refused alike.
    const registryOf = (defaultEngineId?: string) =>
      createEngineRegistry(
        [
          { id: "prod-a", baseUrl: writable.baseUrl },
          { id: "archive", baseUrl: readOnly.baseUrl, readOnly: true },
        ],
        (e) => providerForEntry(e).createClient(e, { type: "none" }),
        {
          refused: [{ id: "old", dialect: "c7", reason: "auth.tokenEnv is missing." }],
          defaultEngineId,
        },
      )
    const toArchive = served(registryOf("archive"))
    const results = [
      await toArchive("engine_resolve_incident", { incidentId: "inc-1" }),
      await toArchive("engine_resolve_incident", { incidentId: "inc-1", engine: "old" }),
      await served(registryOf())("engine_resolve_incident", { incidentId: "inc-1" }),
    ]
    expect(results.map((result) => result.isError)).toEqual([true, true, true])
    expect([...writable.requests, ...readOnly.requests]).toEqual([])
    expect(auditLines()).toEqual(
      ['engine="archive"', 'engine="old"', "engine=-"].map(
        (engine) =>
          `write engine_resolve_incident refused ref=N ${engine} caller="alice" incidentId="inc-1"`,
      ),
    )
  })

  it("logs a write the engine refused as failed", async () => {
    const engine = await fakeEngine({
      "DELETE /incident/inc-1": { status: 404, body: { message: "Incident not found" } },
    })
    await served(registryFor(engine))("engine_resolve_incident", { incidentId: "inc-1" })
    expect(auditLines()).toEqual([
      'write engine_resolve_incident failed ref=N engine="fake" caller="alice" incidentId="inc-1"',
    ])
  })

  it("logs a write whose connection dropped after it left as may-have-applied", async () => {
    const engine = closing(await startRawEngine({ "PUT /job/job-1/retries": reset }))
    const registry = createEngineRegistry([{ id: "prod-a", baseUrl: engine.baseUrl }], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const result = await served(registry)("engine_set_job_retries", { jobId: "job-1", retries: 1 })
    expect(result.content[0].text).toMatch(/may still have been applied/)
    expect(auditLines()).toEqual([
      'write engine_set_job_retries may-have-applied ref=N engine="prod-a" caller="alice" jobId="job-1"',
    ])
  })

  it("masks the caller's own credential in an id, as written and as a URL writes it", async () => {
    const call = served(registryFor(await fakeEngine()))
    await call("engine_resolve_incident", { incidentId: `inc-1 ${TOKEN}` })
    await call("engine_resolve_incident", { incidentId: encodeURIComponent(`Bearer ${TOKEN}`) })
    expect(auditLines()).toEqual(
      ['"inc-1 ***"', '"***"'].map(
        (id) =>
          `write engine_resolve_incident done ref=N engine="fake" caller="alice" incidentId=${id}`,
      ),
    )
  })

  it("logs a write refused on a read-only cluster as refused, naming the cluster", async () => {
    const writable = await fakeEngine({
      "GET /incident/inc-1": {
        body: { id: "inc-1", incidentType: "failedJob", configuration: "job-1" },
      },
    })
    const registry = createEngineRegistry(
      [
        { id: "prod-a", baseUrl: writable.baseUrl },
        { id: "cluster", baseUrl: "https://c8.example/v2", flavor: "camunda8" },
      ],
      (e) => providerForEntry(e).createClient(e, { type: "none" }),
      {
        contractRuntime: () => () => new ContractEngine(FakeWorld.seed().state),
        defaultEngineId: "cluster",
      },
    )
    const call = served(registry)
    // A cluster's profile is read-only, so the enum leaves it out: only the default reaches it.
    await call("engine_retry_incident", { incidentId: "2251799813685251" })
    await call("engine_retry_incident", { incidentId: "inc-1", engine: "prod-a" })
    expect(writable.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /incident/inc-1",
      "PUT /job/job-1/retries",
    ])
    expect(auditLines()).toEqual([
      'write engine_retry_incident refused ref=N engine="cluster" caller="alice" incidentId="2251799813685251"',
      'write engine_retry_incident done ref=N engine="prod-a" caller="alice" incidentId="inc-1"',
    ])
  })
})

describe("the credential an engine write's audit line masks", () => {
  /** A caller without the server's OAuth, whose header names the id it writes to. */
  const CHOSEN = { authorization: "Bearer inc-4711" }

  /** One engine, prod-a, on `engine` with `auth`. */
  const registryOf = (engine: { baseUrl: string }, auth: EngineAuth) =>
    createEngineRegistry([{ id: "prod-a", baseUrl: engine.baseUrl, auth }], (e) =>
      providerForEntry(e).createClient(e, e.auth ?? { type: "none" }),
    )

  it("masks no header the server did not verify and no engine received", async () => {
    const engine = await fakeEngine()
    const call = served(registryOf(engine, { type: "none" }), undefined, CHOSEN)
    const result = await call("engine_resolve_incident", { incidentId: "inc-4711" })
    expect(result.isError).toBeUndefined()
    expect(engine.requests).toHaveLength(1)
    expect(auditLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="prod-a" caller=- incidentId="inc-4711"',
    ])
  })

  it("masks the token a passthrough engine received, also without the server's OAuth", async () => {
    const engine = await fakeEngine()
    const call = served(registryOf(engine, { type: "passthrough" }), undefined, CHOSEN)
    await call("engine_resolve_incident", { incidentId: "inc-4711" })
    expect(auditLines()).toEqual([
      'write engine_resolve_incident done ref=N engine="prod-a" caller=- incidentId="***"',
    ])
  })
})

describe("an engine write that reached no engine", () => {
  /** A loopback port nothing listens on. */
  async function closedPort(): Promise<number> {
    const server = createServer()
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as { port: number }
    await new Promise((resolve) => server.close(resolve))
    return port
  }

  it("logs failed, never refused: Pulse refused nothing", async () => {
    const baseUrl = `http://127.0.0.1:${String(await closedPort())}/engine-rest`
    const registry = createEngineRegistry([{ id: "prod-a", baseUrl }], (e) =>
      providerForEntry(e).createClient(e, { type: "none" }),
    )
    const result = await served(registry)("engine_resolve_incident", { incidentId: "inc-1" })
    expect(result.content[0].text).toMatch(/engine prod-a unreachable/)
    expect(auditLines()).toEqual([
      'write engine_resolve_incident failed ref=N engine="prod-a" caller="alice" incidentId="inc-1"',
    ])
  })
})

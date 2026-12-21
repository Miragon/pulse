import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { queryProcessInstances } from "@miragon/pulse-c7-client/sdk"
import { engineModule } from "./module.js"
import { createConfiguredEngineRegistry, createPlugin, type EnginePluginConfig } from "./plugin.js"
import { resolveEngine } from "./lib/engine/resolve-engine.js"
import {
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_BOARD_DATA,
  ENGINE_BPMN_XML_DATA,
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
  ENGINE_HEALTH_DATA,
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_INSPECT_PROCESS_INSTANCE,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_PROCESS_INSTANCES_DATA,
  ENGINE_LIST_ENGINES,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_FIND_DATA,
  ENGINE_SCREEN_INCIDENT_TEXT_DATA,
  ENGINE_SCREEN_INCIDENTS_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_INSTANCES_DATA,
  ENGINE_SCREEN_JOBS_DATA,
  ENGINE_SCREEN_TASKS_DATA,
  ENGINE_SCREEN_CAUSES_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_VARIABLE_NAMES_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "./tool-names.js"
import { feedPayload } from "./tools/test-support/feed-payload.js"
import { worldReply } from "./tools/test-support/engine-world.js"
import { type FakeEngine, startFakeEngine } from "./tools/test-support/fake-engine.js"

/** The text a call of `name` returns, an error included. */
type Text = (name: string, args?: Record<string, unknown>) => Promise<string>

function boot(config: EnginePluginConfig) {
  const recording = recordingModuleServer()
  createPlugin(config).register(recording.server)
  const text: Text = async (name, args = {}) => {
    const result = await recording.tool(name).call(args)
    return result.content.map((part) => ("text" in part ? part.text : "")).join("")
  }
  return { recording, text }
}

const started: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(started.splice(0).map((engine) => engine.close()))
})

async function fakeEngine(): Promise<FakeEngine> {
  const engine = await startFakeEngine({}, worldReply)
  started.push(engine)
  return engine
}

/** A profile the server refused, as engine-profiles.ts hands it on. */
const REFUSED = {
  id: "locked",
  environment: "prod",
  reason: "auth.tokenEnv names a variable that is not set.",
}

describe("readOnly per profile: every write fails before it runs", () => {
  it("each tool without readOnlyHint throws ENGINE_READ_ONLY on a read-only engine, nothing sent", async () => {
    const readOnly = await fakeEngine()
    const { recording, text } = boot({
      engines: [
        { id: "rw", baseUrl: "http://rw.invalid/engine-rest" },
        { id: "ro", baseUrl: readOnly.baseUrl, readOnly: true },
      ],
      toolset: "admin",
      allowDeployments: true,
    })
    const writes = [...recording.tools.values()].filter(
      ({ config }) => config.annotations?.readOnlyHint !== true,
    )
    // The admin surface's writes: the wrapper is not vacuous.
    expect(writes.length).toBeGreaterThanOrEqual(20)
    for (const { name } of writes) {
      expect(await text(name, { engine: "ro" }), name).toBe(
        '[ENGINE_READ_ONLY] Engine "ro" is read-only on this server: its profile sets readOnly, so no tool writes to it. Nothing was sent.',
      )
    }
    expect(readOnly.requests).toEqual([])
  })

  it("routes a write without `engine` like every call: to the read-only default it fails too", async () => {
    const { text } = boot({
      engines: [
        { id: "rw", baseUrl: "http://rw.invalid/engine-rest" },
        { id: "ro", baseUrl: "http://ro.invalid/engine-rest", readOnly: true },
      ],
      defaultEngine: "ro",
      toolset: "operations",
    })
    expect(await text("engine_set_job_retries", { jobId: "j", retries: 1 })).toMatch(
      /^\[ENGINE_READ_ONLY\] Engine "ro"/,
    )
  })

  it("lets a write through to an engine whose profile is not read-only", async () => {
    const writable = await fakeEngine()
    const { text } = boot({
      engines: [
        { id: "rw", baseUrl: writable.baseUrl },
        { id: "ro", baseUrl: "http://ro.invalid/engine-rest", readOnly: true },
      ],
      toolset: "operations",
    })
    const answer = await text("engine_set_job_retries", { engine: "rw", jobId: "j", retries: 1 })
    expect(answer).not.toContain("ENGINE_READ_ONLY")
    expect(writable.requests.map(({ method, path }) => `${method} ${path}`)).toContain(
      "PUT /job/j/retries",
    )
  })

  it("its transport reads, a reading POST included (the route table marks it), and sends no write", async () => {
    const readOnly = await fakeEngine()
    const { client } = resolveEngine(
      "ro",
      createConfiguredEngineRegistry({
        engines: [{ id: "ro", baseUrl: readOnly.baseUrl, readOnly: true }],
      }),
    )
    await queryProcessInstances({ client, body: {} })
    await expect(
      client.put({ url: "/job/{id}/retries", path: { id: "j" }, body: { retries: 1 } }),
    ).rejects.toThrow(
      "the profile of this engine is read-only on this server; nothing was sent (engine ro)",
    )
    expect(readOnly.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /process-instance",
    ])
  })

  it("tells the widgets which engines take no write", async () => {
    const { text } = boot({
      engines: [
        { id: "rw", baseUrl: "http://rw.invalid/engine-rest" },
        { id: "ro", baseUrl: "http://ro.invalid/engine-rest", readOnly: true },
      ],
      toolset: "operations",
    })
    const feed = feedPayload<{ readOnlyEngines: string[] }>(
      JSON.parse(await text("engine_widget_actions_data")),
    )
    expect(feed.readOnlyEngines).toEqual(["ro"])
  })
})

describe("a refused profile: listed, named in the enum, never routed to", () => {
  const config: EnginePluginConfig = {
    engines: [{ id: "a", baseUrl: "http://a.invalid/engine-rest" }],
    refused: [REFUSED],
    engineIds: ["a", "locked"],
    profileCount: 2,
    toolset: "operations",
  }

  it("engine_list_engines lists it under refused, with its reason and no value", async () => {
    const list = JSON.parse(await boot(config).text(ENGINE_LIST_ENGINES)) as {
      engines: Array<{ id: string }>
      refused: unknown
    }
    expect(list.engines.map(({ id }) => id)).toEqual(["a"])
    expect(list.refused).toEqual([REFUSED])
  })

  it("engine_list_engines carries no refused key without a refused profile", async () => {
    const list = JSON.parse(
      await boot({ engines: config.engines }).text(ENGINE_LIST_ENGINES),
    ) as Record<string, unknown>
    expect(Object.keys(list)).toEqual(["engines", "environments", "defaultEngineId"])
  })

  it("a call naming it fails with ENGINE_PROFILE_REFUSED and the reason, never a variable", async () => {
    expect(await boot(config).text("engine_status", { engine: "locked" })).toBe(
      '[ENGINE_PROFILE_REFUSED] Engine "locked" is configured, but its profile cannot be used: auth.tokenEnv names a variable that is not set. Ask whoever runs this server to fix it.',
    )
  })

  it("a call without `engine` gives ENGINE_NOT_SELECTED: the usable one is no default", async () => {
    expect(await boot(config).text("engine_status")).toBe(
      "[ENGINE_NOT_SELECTED] No engine specified and no default engine configured. Pass `engine`, one of: a.",
    )
  })

  it("a default on it fails a call without `engine` with its reason, never on another engine", async () => {
    expect(await boot({ ...config, defaultEngine: "locked" }).text("engine_status")).toMatch(
      /^\[ENGINE_PROFILE_REFUSED\] Engine "locked" is configured/,
    )
  })

  it("the enum names it, so a call to it says why instead of a schema error", async () => {
    const { recording } = boot(config)
    const engine = recording.tool("engine_status").config.inputSchema as z.ZodObject
    const json = z.toJSONSchema(engine.shape.engine as z.ZodType) as { enum?: string[] }
    expect(json.enum).toEqual(["a", "locked"])
  })

  it("the cockpit opens the picker for it, listing every engine, the refused one included", async () => {
    const { recording } = boot(config)
    for (const args of [{ engine: "locked" }, {}]) {
      const result = await recording.tool(ENGINE_OPEN_COCKPIT).call(args)
      // A refused profile names no dialect, and says it is refused and why: no call reaches it,
      // so the widgets read nothing of it and word the refusal themselves.
      expect(result.structuredContent).toEqual({
        engineId: null,
        engines: [
          { id: "a", environment: "default", dialect: "c7" },
          { id: "locked", environment: "prod", refused: { reason: REFUSED.reason } },
        ],
        start: null,
      })
    }
  })

  it("a named view on it is a tool error with the reason", async () => {
    const answer = await boot(config).text(ENGINE_OPEN_COCKPIT, {
      engine: "locked",
      view: "incidents",
    })
    expect(answer).toMatch(/^\[ENGINE_PROFILE_REFUSED\] Engine "locked"/)
  })
})

describe("a camunda8 profile: served, and every Camunda 7 path refuses it before any request", () => {
  it("lists it with its dialect and answers a call to it without a request to its engine", async () => {
    const [c7, c8] = [await fakeEngine(), await fakeEngine()]
    const config = engineModule.configFromEnv({
      ENGINES_JSON: JSON.stringify({
        defaultProfile: "c8",
        profiles: { c7: { url: c7.baseUrl }, c8: { url: c8.baseUrl, flavor: "camunda8" } },
      }),
    })
    const recording = recordingModuleServer()
    engineModule.createPlugin({ ...config, toolset: "operations" }).register(recording.server)
    const text: Text = async (name, args = {}) => {
      const result = await recording.tool(name).call(args)
      return result.content.map((part) => ("text" in part ? part.text : "")).join("")
    }
    const refusal =
      '[ENGINE_DIALECT_NOT_SERVED] Engine "c8" is a Camunda 8 engine, and this tool or view ' +
      "reads the Camunda 7 REST API (Camunda 7, CIB seven, Operaton), so nothing was sent. On " +
      "this server engine_get_screen, engine_get_board, engine_get_process_definition_xml, " +
      "engine_status, engine_activity_counts, engine_process_stats, " +
      "engine_inspect_process_instance, engine_get_process_instance_variables and " +
      "engine_format_incident_issue read a Camunda 8 engine, " +
      "engine_open_cockpit shows it (view overview, incidents, cluster-detail, process-detail, " +
      "process-instances, instance-detail, incident-detail, jobs, history, board or landing); " +
      `no board names "c8" yet, the server's operator adds one.`
    const list = JSON.parse(await text(ENGINE_LIST_ENGINES)) as {
      engines: Array<{ id: string; dialect: string }>
      refused?: unknown
    }
    expect(list.engines.map(({ id, dialect }) => [id, dialect])).toEqual([
      ["c7", "c7"],
      ["c8", "c8"],
    ])
    expect(list.refused).toBeUndefined()
    expect(await text("engine_list_incidents", { engine: "c8" })).toBe(refusal)
    expect(await text("engine_list_incidents")).toBe(refusal)
    expect(await text("engine_list_process_instances", { engine: "c8" })).toBe(refusal)
    expect(await text("engine_set_job_retries", { engine: "c8", jobId: "j", retries: 1 })).toBe(
      refusal,
    )
    expect(c8.requests).toEqual([])
  })
})

/**
 * The seam of plugin.dialects.test.ts from the module's own configuration: Camunda 8 profiles of
 * ENGINES_JSON, alone or beside a Camunda 7 one, and a board of ENGINE_BOARDS_DIR that names one
 * of them. Nothing is sent: every call here refuses or reads no engine.
 */
describe("createPlugin over Camunda 8 profiles and the boards that name them", () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
  })

  /** The plugin `configFromEnv` configures: `c8` on the board `orders`, `lone` on none. */
  function bootFromEnv(beside: Record<string, unknown> = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-c8-boards-"))
    dirs.push(dir)
    fs.writeFileSync(
      path.join(dir, "orders.board.json"),
      JSON.stringify({ title: "Orders", engines: ["c8"], rows: [{ row: [{ widget: "chart" }] }] }),
    )
    const config = engineModule.configFromEnv({
      ENGINES_JSON: JSON.stringify({
        defaultProfile: "c8",
        profiles: {
          c8: { url: "https://c8.example/v2", flavor: "camunda8" },
          lone: { url: "https://lone.example/v2", flavor: "camunda8" },
          ...beside,
        },
      }),
      ENGINE_BOARDS_DIR: dir,
    })
    const recording = recordingModuleServer()
    engineModule.createPlugin({ ...config, toolset: "admin" }).register(recording.server)
    return recording
  }

  it("a server of Camunda 8 engines alone registers what serves them, and nothing else", async () => {
    const recording = bootFromEnv()
    expect([...recording.tools.keys()].sort()).toEqual(
      [
        ENGINE_LIST_ENGINES,
        ENGINE_OPEN_COCKPIT,
        ENGINE_COCKPIT_OVERVIEW_DATA,
        ENGINE_HEALTH_DATA,
        ENGINE_INCIDENTS_DATA,
        ENGINE_PROCESS_INCIDENTS_DATA,
        ENGINE_PROCESS_INSTANCES_DATA,
        ENGINE_INSTANCE_DETAIL_DATA,
        ENGINE_HISTORY_TIMELINE_DATA,
        ENGINE_JOBS_DATA,
        ENGINE_CLUSTER_DETAIL_DATA,
        ENGINE_ACTIVITY_INCIDENTS_DATA,
        ENGINE_BPMN_XML_DATA,
        ENGINE_BOARD_DATA,
        ENGINE_SCREEN_PROCESSES_DATA,
        ENGINE_SCREEN_PROCESS_DATA,
        ENGINE_SCREEN_INSTANCES_DATA,
        ENGINE_SCREEN_VARIABLE_NAMES_DATA,
        ENGINE_SCREEN_INSTANCE_DATA,
        ENGINE_SCREEN_INCIDENT_TEXT_DATA,
        ENGINE_SCREEN_FIND_DATA,
        ENGINE_SCREEN_INCIDENTS_DATA,
        ENGINE_SCREEN_JOBS_DATA,
        ENGINE_SCREEN_TASKS_DATA,
        ENGINE_SCREEN_CAUSES_DATA,
        ENGINE_SCREEN_VERDICT_DATA,
        "engine_get_screen",
        "engine_get_board",
        "engine_get_process_definition_xml",
        ENGINE_STATUS,
        "engine_activity_counts",
        "engine_process_stats",
        ENGINE_INSPECT_PROCESS_INSTANCE,
        ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
        // An incident's ticket draft (#841 M4).
        "engine_format_incident_issue",
      ].sort(),
    )
    // The prompt drafts through engine_format_incident_issue, which serves a cluster too (#841 M4).
    expect([...recording.prompts.keys()]).toEqual(["draft_incident_ticket"])
    const cockpit = recording.tool(ENGINE_OPEN_COCKPIT).config.inputSchema as z.ZodObject
    expect(Object.keys(cockpit.shape).sort()).toEqual([
      "activityId",
      "board",
      "businessKey",
      "engine",
      "failedOnly",
      "focus",
      "incidentId",
      "incidentType",
      "messageSignature",
      "onlyTenant",
      "processDefinitionKey",
      "processInstanceId",
      "tenantId",
      "variables",
      "view",
    ])
    expect((z.toJSONSchema(cockpit.shape.view as z.ZodType) as { enum: string[] }).enum).toEqual([
      "overview",
      "incidents",
      "cluster-detail",
      "process-detail",
      "process-instances",
      "instance-detail",
      "incident-detail",
      "jobs",
      "history",
      "board",
      "landing",
    ])
    // Without a view it opens the default cluster's overview (#767 C2); the landing, named, is where
    // its engines and boards are, reading nothing.
    const opened = await recording.tool(ENGINE_OPEN_COCKPIT).call({ view: "landing" })
    expect(opened.structuredContent).toMatchObject({
      engineId: null,
      start: { view: { section: "landing" }, data: { boards: [{ id: "orders" }] } },
    })
    expect(JSON.parse(opened.content[0].text)).toMatchObject({ view: "landing" })
  })

  it("names the boards of each engine in its refusal and in the cockpit's engines", async () => {
    const recording = bootFromEnv({ a: { url: "https://a.example/engine-rest" } })
    const refusal = async (engine: string) =>
      (await recording.tool("engine_list_incidents").call({ engine })).content
        .map((part) => ("text" in part ? part.text : ""))
        .join("")
    expect(await refusal("c8")).toContain(
      "On this server engine_get_screen, engine_get_board, engine_get_process_definition_xml, engine_status, engine_activity_counts, engine_process_stats, engine_inspect_process_instance, engine_get_process_instance_variables and engine_format_incident_issue read a Camunda 8 engine, engine_open_cockpit shows it (view overview, incidents, cluster-detail, process-detail, process-instances, instance-detail, incident-detail, jobs, history, board or landing); engine_list_engines lists the boards that name it.",
    )
    expect(await refusal("lone")).toContain(
      'no board names "lone" yet, the server\'s operator adds one.',
    )
    // The landing reads none of them: the cockpit's engines, each with its boards.
    const landing = await recording.tool(ENGINE_OPEN_COCKPIT).call({ view: "landing" })
    expect(landing.structuredContent).toMatchObject({
      engineId: null,
      engines: [
        { id: "c8", environment: "default", dialect: "c8", boards: ["orders"] },
        { id: "lone", environment: "default", dialect: "c8", boards: [] },
        { id: "a", environment: "default", dialect: "c7" },
      ],
      start: { view: { section: "landing" } },
    })
  })
})

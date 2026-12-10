import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  type RecordingModuleServer,
  recordingModuleServer,
} from "@miragon/pulse-widget-shell/testing"
import { BoardParser } from "@miragon/pulse-board"
import type {
  EngineScreenData,
  FindScreenData,
  IncidentListData,
  InstanceScreenData,
} from "@miragon/pulse-screens"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { RuntimeError } from "@miragon/pulse-engine-core"
import {
  FakeEngine as ContractFake,
  FakeWorld,
  PatchedRuntime,
} from "@miragon/pulse-engine-core/testing"
import type { EngineBoard } from "./board-files.js"
import { COCKPIT_ROUTES } from "./data/routes.js"
import { type ContractRuntime, createEngineRegistry } from "./lib/engine/resolve-engine.js"
import { createPlugin, type EnginePluginConfig } from "./plugin.js"
import { providerForEntry } from "./providers/index.js"
import { START_DIALECTS } from "./view-models.dialects.js"
import type { CockpitSection } from "./view-models.js"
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
  ENGINE_LIST_ENGINES,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_FIND_DATA,
  ENGINE_SCREEN_INCIDENT_TEXT_DATA,
  ENGINE_SCREEN_INCIDENTS_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_JOBS_DATA,
  ENGINE_SCREEN_TASKS_DATA,
  ENGINE_SCREEN_CAUSES_DATA,
  ENGINE_SCREEN_INSTANCES_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_VARIABLE_NAMES_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_PROCESS_INSTANCES_DATA,
  ENGINE_STATUS,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "./tool-names.js"
import { worldReply } from "./tools/test-support/engine-world.js"
import { type FakeEngine, startFakeEngine } from "./tools/test-support/fake-engine.js"
import { feedPayload } from "./tools/test-support/feed-payload.js"

/**
 * An engine of another dialect beside a Camunda 7 one, hand-built: its runtime factory is a spy.
 * Every tool and feed of the admin surface offers it only where its mark serves its dialect (the
 * engine list, the board feed, the XML feed, the screen feeds, the cockpit's overview, incidents,
 * process, its instance list, an instance and its history, board and landing with their feeds),
 * and the call-time net refuses it elsewhere before its runtime is built, the default engine above
 * all.
 */
describe("createPlugin on an engine of another dialect", () => {
  const started: FakeEngine[] = []
  afterEach(async () => {
    await Promise.all(started.splice(0).map((engine) => engine.close()))
  })

  const ORDERS: EngineBoard = (() => {
    const parsed = BoardParser.parse(
      JSON.stringify({
        title: "Orders",
        engines: ["a", "c8"],
        rows: [{ row: [{ widget: "counter", props: { filter: { process: "order" } } }] }],
      }),
    )
    if (!("board" in parsed)) throw new Error(JSON.stringify(parsed.problems))
    return { id: "orders", file: "orders.board.json", board: parsed.board, notes: [] }
  })()

  /**
   * The admin surface over a Camunda 7 engine `a` and the Camunda 8 engine `c8`, which the board
   * `orders` names; `cockpitUrl` its profile's, `defaultEngine` where a call without one goes.
   */
  async function bootOverBoth(cockpitUrl?: string, defaultEngine?: string) {
    const shop = await startFakeEngine({}, worldReply)
    started.push(shop)
    const runtime = vi.fn<ContractRuntime>(() => new ContractFake(FakeWorld.seed().state))
    const config: EnginePluginConfig = {
      engines: [
        { id: "a", baseUrl: shop.baseUrl },
        {
          id: "c8",
          baseUrl: "https://c8.example/v2",
          flavor: "camunda8",
          ...(cockpitUrl === undefined ? {} : { cockpitUrl }),
        },
      ],
      toolset: "admin",
      allowDeployments: true,
      boards: { boards: [ORDERS], refused: [] },
      ...(defaultEngine === undefined ? {} : { defaultEngine }),
    }
    const registry = createEngineRegistry(
      config.engines,
      (e) => providerForEntry(e).createClient(e, { type: "none" }),
      {
        contractRuntime: () => runtime,
        boardsNaming: (id) => (id === "c8" ? ["orders"] : []),
        defaultEngineId: defaultEngine,
      },
    )
    const recording = recordingModuleServer()
    createPlugin(config, registry).register(recording.server)
    const text = async (name: string, args: Record<string, unknown>) =>
      (await recording.tool(name).call(args)).content
        .map((part) => ("text" in part ? part.text : ""))
        .join("")
    return { recording, runtime, shop, text }
  }

  /** What serves such an engine, or reads none (the widget actions). */
  const SERVING = [
    ENGINE_LIST_ENGINES,
    ENGINE_BOARD_DATA,
    ENGINE_BPMN_XML_DATA,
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
    ENGINE_OPEN_COCKPIT,
    // The cockpit's overview and incidents (#767 C2), its process (C4), its instance list (C3), an
    // instance and its history (C5), its jobs (#841 J4).
    ENGINE_COCKPIT_OVERVIEW_DATA,
    ENGINE_HEALTH_DATA,
    ENGINE_INCIDENTS_DATA,
    ENGINE_PROCESS_INCIDENTS_DATA,
    ENGINE_PROCESS_INSTANCES_DATA,
    ENGINE_INSTANCE_DETAIL_DATA,
    ENGINE_HISTORY_TIMELINE_DATA,
    ENGINE_JOBS_DATA,
    // A cause, and the incidents of a process's activity (#767 C7).
    ENGINE_CLUSTER_DETAIL_DATA,
    ENGINE_ACTIVITY_INCIDENTS_DATA,
    ENGINE_WIDGET_ACTIONS_DATA,
    // The screens and boards as JSON (#666), as the feeds they build alike, a version's XML, the
    // triage, a process's counts per activity and its numbers (#767), an instance's inspection
    // (#841 M1) and its own variables (M3).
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
  ]
  const REFUSAL = '[ENGINE_DIALECT_NOT_SERVED] Engine "c8" is a Camunda 8 engine'
  /**
   * The writes that serve the dialect (#842 S5 and S9), with arguments each takes, which this
   * cluster's profile keeps read-only.
   */
  const WRITING: Readonly<Record<string, Record<string, string>>> = {
    engine_retry_incident: { incidentId: "2251799813685251" },
    engine_change_variable: {
      processInstanceId: "2251799813685250",
      variableName: "amount",
      valueJson: "43",
    },
    engine_cancel_process_instance: { processInstanceId: "2251799813685250", reason: "Withdrawn." },
  }
  const READ_ONLY = '[ENGINE_READ_ONLY] Engine "c8" is read-only on this server'
  const unserved = (name: string) => !SERVING.includes(name) && !Object.hasOwn(WRITING, name)

  /** The `engine` values a registered tool offers; none without the parameter. */
  function offered(recording: RecordingModuleServer, name: string): string[] | undefined {
    const input = recording.tool(name).config.inputSchema as z.ZodObject | undefined
    const engine = input?.shape.engine as z.ZodType | undefined
    return engine === undefined ? undefined : (z.toJSONSchema(engine) as { enum: string[] }).enum
  }

  it("offers it to no tool, feed or engine view that does not serve its dialect", async () => {
    const { recording } = await bootOverBoth()
    const others = [...recording.tools.keys()].filter(unserved)
    // Every other tool and feed, as dialect-refusal.e2e.test.ts counts those beside such an engine.
    expect(others).toHaveLength(43)
    for (const name of others) expect(offered(recording, name), name).toEqual(["a"])
    // The writes that serve its dialect offer it, read-only as it is: a call naming it hears why.
    for (const name of Object.keys(WRITING)) {
      expect(offered(recording, name), name).toEqual(["a", "c8"])
    }
    expect(offered(recording, ENGINE_BPMN_XML_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_PROCESSES_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_PROCESS_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_INSTANCES_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_VARIABLE_NAMES_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_INSTANCE_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_INCIDENT_TEXT_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_FIND_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_INCIDENTS_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_SCREEN_VERDICT_DATA)).toEqual(["a", "c8"])
    expect(offered(recording, "engine_get_screen")).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_STATUS)).toEqual(["a", "c8"])
    expect(offered(recording, "engine_get_process_definition_xml")).toEqual(["a", "c8"])
    expect(offered(recording, "engine_activity_counts")).toEqual(["a", "c8"])
    expect(offered(recording, "engine_process_stats")).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_INSPECT_PROCESS_INSTANCE)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_GET_PROCESS_INSTANCE_VARIABLES)).toEqual(["a", "c8"])
    expect(offered(recording, "engine_format_incident_issue")).toEqual(["a", "c8"])
    for (const feed of [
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
    ]) {
      expect(offered(recording, feed), feed).toEqual(["a", "c8"])
    }
    // A board names its engines itself.
    expect(offered(recording, "engine_get_board")).toBeUndefined()
    // The cockpit's `engine` names every engine it shows: a route of one engine refuses this one.
    expect(offered(recording, ENGINE_OPEN_COCKPIT)).toEqual(["a", "c8"])
    expect(offered(recording, ENGINE_LIST_ENGINES)).toBeUndefined()
  })

  it("its call-time net refuses it as the default before building its runtime or sending anything", async () => {
    const { recording, runtime, shop, text } = await bootOverBoth(undefined, "c8")
    const refused = [...recording.tools.keys()].filter(unserved)
    for (const name of refused) {
      expect(await text(name, {}), name).toMatch(new RegExp(`^${escape(REFUSAL)}`))
      // Named, as no enum lets a model: the same net.
      expect(await text(name, { engine: "c8" }), name).toMatch(new RegExp(`^${escape(REFUSAL)}`))
    }
    // The writes that serve the dialect refuse it as read-only, default or named in their enum.
    for (const [name, args] of Object.entries(WRITING)) {
      for (const named of [{}, { engine: "c8" }]) {
        expect(await text(name, { ...args, ...named }), name).toMatch(
          new RegExp(`^${escape(READ_ONLY)}`),
        )
      }
    }
    expect(runtime).not.toHaveBeenCalled()
    expect(shop.requests).toEqual([])
  })

  /**
   * The engine views of the cockpit `engine_open_cockpit` opens on no Camunda 8 engine: neither
   * their mark serves it nor are they opened elsewhere there (an incident at its instance, C7).
   */
  const unservedViews = () =>
    (Object.keys(COCKPIT_ROUTES) as CockpitSection[]).filter(
      (view) => COCKPIT_ROUTES[view].scope === "engine" && !START_DIALECTS[view].includes("c8"),
    )

  // Since its jobs read it (#841 J4), every engine view opens it, its incident at its instance.
  it("opens every engine view of the cockpit on it, and its overview without a view", async () => {
    const { recording } = await bootOverBoth(undefined, "c8")
    expect(unservedViews()).toEqual([])
    const overview = await recording.tool(ENGINE_OPEN_COCKPIT).call({})
    expect(overview.isError).not.toBe(true)
    expect(overview.structuredContent).toMatchObject({
      engineId: "c8",
      start: { view: { section: "overview" } },
    })
  })

  // A page's link or the chat names it: its overview, incidents, instance list and jobs read it.
  it("named, its overview, incidents, instances and jobs open, and an incident at its instance", async () => {
    const { text, recording } = await bootOverBoth()
    // An incident opens at its instance (C7): the cluster is asked for it, never refused unread.
    expect(
      await text(ENGINE_OPEN_COCKPIT, { view: "incident-detail", incidentId: "i-1", engine: "c8" }),
    ).toMatch(/^\[UNKNOWN_INCIDENT\] Incident "i-1" is not open on engine "c8"/)
    for (const view of [undefined, "overview", "incidents", "process-instances", "jobs"]) {
      const opened = await recording.tool(ENGINE_OPEN_COCKPIT).call({ view, engine: "c8" })
      expect(opened.isError, String(view)).not.toBe(true)
      expect(opened.structuredContent).toMatchObject({
        engineId: "c8",
        start: { view: { section: view ?? "overview" } },
      })
    }
  })

  it("lists it without reading it, and names it among the engines no write reaches", async () => {
    const { recording, runtime } = await bootOverBoth()
    const list = JSON.parse(
      (await recording.tool(ENGINE_LIST_ENGINES).call({})).content[0].text,
    ) as { engines: unknown[] }
    expect(list.engines).toEqual([
      expect.objectContaining({ id: "a", dialect: "c7" }),
      {
        id: "c8",
        environment: "default",
        dialect: "c8",
        flavor: "camunda8",
        engineName: "Camunda 8",
      },
    ])
    const actions = feedPayload<{ readOnlyEngines: string[] }>(
      await recording.tool(ENGINE_WIDGET_ACTIONS_DATA).call({}),
    )
    expect(actions.readOnlyEngines).toEqual(["c8"])
    expect(runtime).not.toHaveBeenCalled()
  })

  it("serves the XML feed, the board feed and the screen feeds through its runtime", async () => {
    const { recording, runtime } = await bootOverBoth()
    const definitionId = FakeWorld.seed().world.definitionIds["order@1"]
    const xml = feedPayload<{ bpmnXml: string | null }>(
      await recording
        .tool(ENGINE_BPMN_XML_DATA)
        .call({ engine: "c8", processDefinitionId: definitionId }),
    )
    expect(xml.bpmnXml).toContain("<bpmn:definitions")
    const board = feedPayload<{ engines: Array<{ name: string; state: string }> }>(
      await recording.tool(ENGINE_BOARD_DATA).call({ board: "orders" }),
    )
    expect(board.engines.map(({ name, state }) => [name, state])).toEqual([
      ["a", "ready"],
      ["c8", "ready"],
    ])
    // The web app's engine screen of the kit's world: the numbers its builder gives that world.
    const screen = feedPayload<EngineScreenData>(
      await recording.tool(ENGINE_SCREEN_PROCESSES_DATA).call({ engine: "c8" }),
    )
    expect(ScreenFigures.engine(screen)).toEqual(ScreenFigures.engine(WORLD_SCREENS.engine))
    // Its instance screen and the text of the root incident the instance it called holds.
    const called = WORLD_SCREENS.calledInstance
    const instance = feedPayload<InstanceScreenData>(
      await recording
        .tool(ENGINE_SCREEN_INSTANCE_DATA)
        .call({ engine: "c8", instance: called.instance.id }),
    )
    expect(ScreenFigures.instance(instance)).toEqual(ScreenFigures.instance(called))
    const [card] = called.incidents
    const text = feedPayload<{ rootCause: string | null }>(
      await recording
        .tool(ENGINE_SCREEN_INCIDENT_TEXT_DATA)
        .call({ engine: "c8", incident: card?.rootIncident.id }),
    )
    expect(text.rootCause).toBe(card?.rootCauseLine)
    // What the search finds on it by a business key.
    const found = feedPayload<FindScreenData>(
      await recording.tool(ENGINE_SCREEN_FIND_DATA).call({ engine: "c8", text: "ORD-1003" }),
    )
    expect(ScreenFigures.find(found)).toEqual(ScreenFigures.find(WORLD_SCREENS.find))
    // Its open root incidents beside the processes that hold them.
    const incidents = feedPayload<IncidentListData>(
      await recording.tool(ENGINE_SCREEN_INCIDENTS_DATA).call({ engine: "c8" }),
    )
    expect(ScreenFigures.incidentList(incidents)).toEqual(
      ScreenFigures.incidentList(WORLD_SCREENS.incidentList),
    )
    expect(runtime).toHaveBeenCalled()
  })

  it("says a failed XML read with the contract's failure and the hint it carries", async () => {
    const { runtime, text } = await bootOverBoth()
    const refusal = (hint?: string) =>
      new RuntimeError("misconfigured", "[404 NOT_FOUND] No such path (engine c8)", { hint })
    const failing = (error: RuntimeError) => () =>
      new PatchedRuntime(new ContractFake(FakeWorld.seed().state), {
        getDiagramXml: () => Promise.reject(error),
      })
    const xml = { engine: "c8", processDefinitionId: "2251799813685249" }
    runtime.mockImplementation(failing(refusal("The url must end in /v2.")))
    expect(await text(ENGINE_BPMN_XML_DATA, xml)).toBe(
      "[misconfigured] [404 NOT_FOUND] No such path (engine c8) The url must end in /v2.",
    )
    runtime.mockImplementation(failing(refusal()))
    expect(await text(ENGINE_BPMN_XML_DATA, xml)).toBe(
      "[misconfigured] [404 NOT_FOUND] No such path (engine c8)",
    )
  })

  it("hands the cockpit each engine's dialect, and for this one the boards that name it", async () => {
    const { recording, runtime } = await bootOverBoth()
    const picker = await recording.tool(ENGINE_OPEN_COCKPIT).call({})
    expect(picker.structuredContent).toEqual({
      engineId: null,
      engines: [
        { id: "a", environment: "default", dialect: "c7" },
        { id: "c8", environment: "default", dialect: "c8", boards: ["orders"] },
      ],
      start: null,
    })
    expect(runtime).not.toHaveBeenCalled()
  })

  it.each([
    ["https://operate.example/operate", "https://operate.example/operate"],
    [" http://localhost:8088/operate/ ", "http://localhost:8088/operate/"],
    ["javascript:alert(1)", undefined],
    ["operate.example/operate", undefined],
  ])("hands the cockpit its web app from cockpitUrl %j, http(s) only", async (url, webAppUrl) => {
    const { recording } = await bootOverBoth(url)
    const picker = await recording.tool(ENGINE_OPEN_COCKPIT).call({})
    const [, c8] = (picker.structuredContent as { engines: Array<Record<string, unknown>> }).engines
    expect(c8.webAppUrl).toBe(webAppUrl)
  })

  it("serves the cockpit's board and landing", async () => {
    const { recording } = await bootOverBoth()
    const board = await recording.tool(ENGINE_OPEN_COCKPIT).call({ view: "board", board: "orders" })
    expect(board.structuredContent).toMatchObject({
      engineId: null,
      engines: [{ id: "a" }, { id: "c8" }],
      start: { view: { section: "board", board: "orders" } },
    })
    const landing = await recording.tool(ENGINE_OPEN_COCKPIT).call({ view: "landing" })
    expect(landing.structuredContent).toMatchObject({
      start: { view: { section: "landing" }, data: { boards: [{ id: "orders" }] } },
    })
  })
})

/** `text` as a literal in a regular expression. */
function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

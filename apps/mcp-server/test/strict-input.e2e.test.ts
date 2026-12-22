import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { isModelVisible } from "./golden.js"

/**
 * Strict tool inputs on the wire (#329). A non-strict input schema lets the
 * server STRIP an unknown key before the handler runs: a misnamed optional
 * filter (`processDefinitionKey` on a tool that only knows
 * `processDefinitionId`) then returned engine-wide results with no error, and
 * the model attributed them to the process it asked about. Every tool
 * (model-facing tools AND the app-only `*_data` feeds, which our own widgets
 * call; a stale widget argument must surface as an error, not as quietly
 * unfiltered data) must refuse an unknown key with a tool error that names
 * the valid keys, and advertise `additionalProperties: false`.
 */

interface WireTool {
  name: string
  inputSchema: { properties?: Record<string, unknown>; additionalProperties?: unknown }
  _meta?: { ui?: { visibility?: unknown } } & Record<string, unknown>
  annotations?: { destructiveHint?: boolean; readOnlyHint?: boolean }
}

const PROBE_KEY = "__strictInputProbe"

function errorText(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? []
  return content.map((part) => part.text ?? "").join("\n")
}

describe("strict tool inputs on the wire (full surface)", () => {
  let server: BootedServer
  let tools: WireTool[]

  beforeAll(async () => {
    server = await bootServer({
      env: {
        MCP_ACTIVE_MODULES: "engine:admin",
        ENGINE_ALLOW_DEPLOYMENTS: "true",
      },
    })
    tools = (await server.client.listTools()).tools
  })

  afterAll(async () => {
    await server?.close()
  })

  it("covers every tool, model-facing and app-only (the guard is not vacuous)", () => {
    // The engine module's tools.
    expect(tools.every((tool) => tool.name.startsWith("engine_"))).toBe(true)
    // The model-visible floor is pinned at the engine module's count.
    expect(tools.filter(isModelVisible).length).toBeGreaterThanOrEqual(47)
    expect(tools.filter((tool) => !isModelVisible(tool)).length).toBeGreaterThanOrEqual(15)
    // The engine list and the history/stacktrace reads (#340) are probed like the rest.
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "engine_list_engines",
        "engine_query_historic_incidents",
        "engine_get_job_stacktrace",
      ]),
    )
  })

  it("every tool advertises additionalProperties: false", () => {
    const open = tools
      .filter((tool) => tool.inputSchema.additionalProperties !== false)
      .map((tool) => tool.name)
    expect(open, "tools whose advertised input accepts unknown keys").toEqual([])
  })

  // Strict input makes the vocabulary load-bearing: a model that learned a
  // name on one tool is REFUSED on the next tool that spells the same concept
  // differently. The naming rule (CLAUDE.md, invariant 5) keeps one spelling
  // per concept; these are the spellings it retired.
  it("no tool takes a name the naming rule retired", () => {
    const RETIRED: Record<string, string> = {
      key: "processDefinitionKey",
      id: "<entity>Id",
      limit: "maxResults",
      elementId: "activityId",
      taskAssignee: "assignee",
      withIncidentsOnly: "withIncidents",
    }
    const offenders = tools.flatMap((tool) =>
      Object.keys(tool.inputSchema.properties ?? {})
        .filter((param) => Object.hasOwn(RETIRED, param))
        .map((param) => `${tool.name}.${param} → ${RETIRED[param]}`),
    )
    expect(offenders).toEqual([])
  })

  // A list of a key's runs narrowed to one tenant has one name on every tool that takes it, a
  // tenant's id or null for the runs in none: the cockpit's start of its jobs (owner decision
  // 2026-12-11) as the feeds of its lists, so a page's address of the list reopens it with the
  // arguments its feed read. A process's tenant is another concept with a name of its own,
  // `tenantId` (the module instructions: a key's process in that tenant, without it a view's or a
  // screen's the key's process without one), so a call that names the cockpit's jobs by it, as
  // engine_get_screen's jobs name their process, hears the name the list takes.
  it("takes a list's tenant as onlyTenant on the cockpit and its lists' feeds, never as tenantId", async () => {
    const taking = tools.filter((tool) => "onlyTenant" in (tool.inputSchema.properties ?? {}))
    expect(taking.map(({ name }) => name).sort()).toEqual([
      "engine_jobs_data",
      "engine_open_cockpit",
      "engine_process_instances_data",
    ])
    for (const tool of taking) {
      expect(tool.inputSchema.properties?.onlyTenant, tool.name).toMatchObject({
        anyOf: [{ minLength: 1, type: "string" }, { type: "null" }],
      })
    }
    const result = await server.client.callTool({
      name: "engine_open_cockpit",
      arguments: { view: "jobs", processDefinitionKey: "invoice", tenantId: "north" },
    })
    expect(result.isError).toBe(true)
    expect(errorText(result)).toContain(
      'tenantId: view "jobs" takes no tenantId (it takes processDefinitionKey, onlyTenant, failedOnly).',
    )
  })

  // A plan's token has one name on every tool that answers a plan first (W7 (c) of #842). The wire
  // shows the destructive half of the rule; which other writes plan, a bulk one or one that plans
  // only some of its calls (a message to every match), only their registrations say, so the engine
  // module's set is held by `needsPlan` over them (write-plans.wire.test.ts).
  it("takes a plan's token as planToken on every destructive write and the message's, on writes alone", () => {
    const names = (list: WireTool[]) => list.map(({ name }) => name).sort()
    const taking = tools.filter((tool) => "planToken" in (tool.inputSchema.properties ?? {}))
    const destructive = tools.filter((tool) => tool.annotations?.destructiveHint === true)
    expect(destructive.length).toBeGreaterThan(0)
    expect(names(taking)).toEqual([...names(destructive), "engine_correlate_message"].sort())
    expect(names(taking.filter((tool) => tool.annotations?.readOnlyHint === true))).toEqual([])
    const offenders = tools.flatMap((tool) =>
      Object.keys(tool.inputSchema.properties ?? {}).filter(
        (param) => /token/i.test(param) && param !== "planToken",
      ),
    )
    expect(offenders).toEqual([])
  })

  // The cancel's reason is required (W11 (a) of #842): its input refuses a blank one, so the call
  // answers no plan, and nobody confirms a call its handler would refuse.
  it("refuses a blank reason for the cancel by its input, before any plan", async () => {
    for (const reason of ["", "   "]) {
      const result = await server.client.callTool({
        name: "engine_cancel_process_instance",
        arguments: { processInstanceId: "pi-1", reason },
      })
      expect(result.isError).toBe(true)
      expect(errorText(result)).toContain("reason")
      expect(errorText(result)).not.toContain("planToken")
      expect(result.structuredContent).toBeUndefined()
    }
  })

  it("every tool refuses an unknown key with a tool error naming the valid keys", async () => {
    const failures: string[] = []
    for (const tool of tools) {
      const result = await server.client.callTool({
        name: tool.name,
        arguments: { [PROBE_KEY]: true },
      })
      const text = errorText(result)
      const valid = Object.keys(tool.inputSchema.properties ?? {})
      const named =
        valid.length === 0
          ? text.includes("This tool takes no arguments")
          : valid.every((key) => text.includes(JSON.stringify(key)))
      if (result.isError !== true || !text.includes(`Unknown key "${PROBE_KEY}"`) || !named) {
        failures.push(`${tool.name}: ${result.isError === true ? text : "accepted the call"}`)
      }
    }
    expect(failures).toEqual([])
  })
})

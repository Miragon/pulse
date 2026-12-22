import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import { bootServer } from "./boot-server.js"
import { clusterWorld, INSTANCE_KEY } from "./engine-goldens/c8-cluster-world.js"
import { type FakeC8Cluster, startC8Cluster } from "./engine-goldens/fake-c8-cluster.js"
import { type JsonSchema, requiredOf } from "./schema-args.js"

/**
 * Read-only engines in a write's `engine` enum through the real boot (#842, owner decision
 * 2026-12-09): each write offers the read-only engines of its dialects beside the writable ones, so
 * a call naming one passes its input and the call-time net refuses it with ENGINE_READ_ONLY, saying
 * why: on a cluster the retry, the variable change and the cancel at its plan, each leaving its
 * audit line `refused`, on a server with OAuth (the profile leaves readOnly out or says true) and
 * on one without (it says false). Nothing reaches the cluster or its token endpoint. A call without
 * `engine` and no default names the engines that take it, a write's writable ones alone.
 */

const SECRET = "ENGINE_SECRET_C8_CLIENT"
const INCIDENT_KEY = "2251799813685387"
const REASON = "The order was withdrawn."

/** Each write that serves a cluster, its arguments naming it, and the ids its audit line names. */
const WRITES = [
  {
    name: "engine_retry_incident",
    args: { incidentId: INCIDENT_KEY },
    ids: `incidentId="${INCIDENT_KEY}"`,
  },
  {
    name: "engine_change_variable",
    args: { processInstanceId: INSTANCE_KEY, variableName: "amount", valueJson: "43" },
    ids: `processInstanceId="${INSTANCE_KEY}" variableName="amount"`,
  },
  {
    name: "engine_cancel_process_instance",
    args: { processInstanceId: INSTANCE_KEY, reason: REASON },
    ids: `processInstanceId="${INSTANCE_KEY}" reason="${REASON}"`,
  },
] as const

/** The servers, the cluster's profile on each, and why the cluster is read-only there. */
const SERVERS = [
  {
    server: "with OAuth, a profile that leaves readOnly out",
    signedIn: true,
    readOnly: {},
    because: 'its profile is a Camunda 8 one, read-only unless it says "readOnly": false',
    caller: '"demo"',
  },
  {
    server: "with OAuth, a profile that says true",
    signedIn: true,
    readOnly: { readOnly: true },
    because: "its profile sets readOnly",
    caller: '"demo"',
  },
  {
    server: "without OAuth, a profile that says false",
    signedIn: false,
    readOnly: { readOnly: false },
    because:
      "this server has no OAuth, and a Camunda 8 cluster takes writes only from callers who sign in",
    caller: "-",
  },
] as const

let log: MockInstance<(line: string) => void>
const clusters: FakeC8Cluster[] = []

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(clusters.splice(0).map((cluster) => cluster.close()))
})

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

const auditLines = () =>
  log.mock.calls
    .map(([logged]) => String(logged))
    .filter((logged) => logged.startsWith("write "))
    .map((line) => line.replace(/ ref=\d+ /, " ref=N "))

describe.each(SERVERS)("a write naming a read-only cluster, $server", (setting) => {
  it("is offered by each write of its dialect and refused with ENGINE_READ_ONLY, saying why", async () => {
    const cluster = await startC8Cluster(clusterWorld)
    clusters.push(cluster)
    const server = await bootServer({
      signedIn: setting.signedIn,
      env: {
        MCP_ACTIVE_MODULES: "engine:admin",
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({
          profiles: {
            shop: { url: "http://127.0.0.1:1/engine-rest" },
            c8: { ...cluster.profile(SECRET), ...setting.readOnly },
          },
        }),
        [SECRET]: "s3cret-of-the-client",
      },
    })
    try {
      const { tools } = await server.client.listTools()
      for (const { name, args } of WRITES) {
        const tool = tools.find((listed) => listed.name === name)
        expect(tool?.inputSchema.properties?.engine, name).toEqual({
          type: "string",
          enum: ["shop", "c8"],
        })
        const result = await server.client.callTool({ name, arguments: { ...args, engine: "c8" } })
        expect([name, result.isError, textOf(result)]).toEqual([
          name,
          true,
          `[ENGINE_READ_ONLY] Engine "c8" is read-only on this server: ${setting.because}, so no tool writes to it. Nothing was sent.`,
        ])
      }
      expect(auditLines()).toEqual(
        WRITES.map(
          ({ name, ids }) =>
            `write ${name} refused ref=N engine="c8" caller=${setting.caller} ${ids}`,
        ),
      )
      expect(cluster.sent()).toEqual([])
    } finally {
      await server.close()
    }
  })
})

describe("no default beside a Camunda 7 engine, a read-only one and a read-only cluster", () => {
  /** The engines that take no write there. */
  const READ_ONLY: readonly unknown[] = ["c8", "ro"]
  /** The ids a tool requires that its default value would not pass. */
  const OVERRIDES: Readonly<Record<string, Record<string, unknown>>> = {
    engine_inspect_process_instance: { processInstanceId: INSTANCE_KEY },
  }
  const notSelected = (ids: readonly unknown[]) =>
    `[ENGINE_NOT_SELECTED] No engine specified and no default engine configured. Pass \`engine\`, one of: ${ids.join(", ")}.`

  it("names, for a call without `engine`, the engines its enum offers that take it, a write's writable ones", async () => {
    const cluster = await startC8Cluster(clusterWorld)
    clusters.push(cluster)
    const server = await bootServer({
      env: {
        MCP_ACTIVE_MODULES: "engine:admin",
        ENGINE_ALLOW_DEPLOYMENTS: "true",
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({
          profiles: {
            c8: cluster.profile(SECRET),
            shop: { url: "http://127.0.0.1:1/engine-rest" },
            ro: { url: "http://127.0.0.1:2/engine-rest", readOnly: true },
          },
        }),
        [SECRET]: "s3cret-of-the-client",
      },
    })
    try {
      const { tools } = await server.client.listTools()
      const offers = new Map(
        tools.map((tool) => [tool.name, (tool.inputSchema as JsonSchema).properties?.engine?.enum]),
      )
      const answers: string[] = []
      for (const tool of tools) {
        const engines = offers.get(tool.name)
        if (engines === undefined || tool.name === "engine_open_cockpit") continue
        const read = tool.annotations?.readOnlyHint === true
        const takes = engines.filter((id) => read || !READ_ONLY.includes(id))
        const args = { ...requiredOf(tool.inputSchema as JsonSchema), ...OVERRIDES[tool.name] }
        const text = textOf(await server.client.callTool({ name: tool.name, arguments: args }))
        answers.push(text === notSelected(takes) ? "named" : `${tool.name}: ${text}`)
      }
      expect(answers.filter((answer) => answer !== "named")).toEqual([])
      expect(offers.get("engine_list_process_instances")).toEqual(["shop", "ro"])
      expect(offers.get("engine_set_job_retries")).toEqual(["shop", "ro"])
      expect(offers.get("engine_retry_incident")).toEqual(["c8", "shop", "ro"])
      expect(offers.get("engine_bpmn_xml_data")).toEqual(["c8", "shop", "ro"])
      expect(cluster.sent()).toEqual([])
    } finally {
      await server.close()
    }
  })
})

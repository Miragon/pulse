/**
 * The model's lists of a process across its versions (#767, slice B7): `engine_get_screen` kinds
 * `instances`, `incidents`, `jobs` and `tasks` take a process by its key and its tenant in a
 * version's place, the process its key names alone where no tenant is asked (engine-core's `ProcessTenants`, as the
 * process screen reads it), and read them as the engine contract's filters, over the kit's fake
 * engine with its tenants' instances beside the world, each answer the strict JSON form of its
 * kind (screen-forms.ts).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import type {
  IncidentListData,
  JobListData,
  ProcessInstanceListData,
  TaskListData,
} from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../module.js"
import type { ScreenFormData } from "../data/json-forms.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { INCIDENT_LIST_FORM, PROCESS_INSTANCE_LIST_FORM } from "./test-support/screen-forms.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", () => ({
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

const SEEDED = FakeWorld.seedWithTenants()
const { tenantWorld } = SEEDED

/**
 * The fake with its tenants' instances, every filter and every versions read it is asked recorded;
 * the label's version without a tenant left out where `onlyInTenants`.
 */
function engineOf(onlyInTenants: boolean) {
  const engine = new FakeEngine(SEEDED.state)
  const asked: object[] = []
  const versions: (string | null)[] = []
  const listVersions: ProcessRuntime["listVersions"] = (id, tenantId) => {
    versions.push(tenantId)
    return onlyInTenants && id === "pulse-label" && tenantId === null
      ? Promise.resolve([])
      : engine.listVersions(id, tenantId)
  }
  const runtimeOfEngine: ProcessRuntime = new PatchedRuntime(engine, {
    listVersions,
    searchInstances: (filter, page) => {
      asked.push(filter)
      return engine.searchInstances(filter, page)
    },
    searchIncidents: (filter, page) => {
      asked.push(filter)
      return engine.searchIncidents(filter, page)
    },
    searchJobs: (filter, page) => {
      asked.push(filter)
      return engine.searchJobs(filter, page)
    },
    searchOpenTasks: (filter, page) => {
      asked.push(filter)
      return engine.searchOpenTasks(filter, page)
    },
  })
  return { runtime: runtimeOfEngine, asked, versions }
}

async function screenOf<Data>(args: Record<string, unknown>, onlyInTenants = false) {
  const { runtime: current, asked, versions } = engineOf(onlyInTenants)
  runtime.current = current
  const profiles = { tenants: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" } }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const tool = recording.tool("engine_get_screen")
  const result = (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
    isError?: boolean
    content: { text: string }[]
  }
  if (result.isError === true) return { error: result.content[0]?.text, asked, versions }
  return { data: feedPayload<ScreenFormData>(result).data as Data, asked, versions }
}

describe("a process's instance list across its versions", () => {
  it("lists every version's instances of the process in its tenant, counted, each naming its version", async () => {
    const { data, asked } = await screenOf<ProcessInstanceListData>({
      screen: "instances",
      scope: "all",
      processDefinitionKey: "pulse-label",
      tenantId: WORLD_TENANT.south,
    })

    expect(PROCESS_INSTANCE_LIST_FORM.parse(data)).toStrictEqual(data)
    expect(data?.process).toStrictEqual({
      bpmnProcessId: "pulse-label",
      tenantId: WORLD_TENANT.south,
    })
    expect(data?.rows.map(({ id, definition }) => [id, definition.version])).toStrictEqual([
      [tenantWorld.instanceIds["LBL-S-1"], 1],
      [tenantWorld.instanceIds["LBL-S-2"], 2],
    ])
    expect(data?.counts).toStrictEqual({ running: 2, withIncident: 2, ended: 0, all: 2 })
    expect(asked).toStrictEqual([{ bpmnProcessId: "pulse-label", tenantId: WORLD_TENANT.south }])
  })

  it("lists the process its key names alone: the one without a tenant, else the first tenant's by id", async () => {
    const none = await screenOf<ProcessInstanceListData>({
      screen: "instances",
      scope: "withIncident",
      processDefinitionKey: "pulse-label",
    })
    const north = await screenOf<ProcessInstanceListData>(
      { screen: "instances", scope: "withIncident", processDefinitionKey: "pulse-label" },
      true,
    )

    expect(PROCESS_INSTANCE_LIST_FORM.parse(none.data)).toStrictEqual(none.data)
    expect(PROCESS_INSTANCE_LIST_FORM.parse(north.data)).toStrictEqual(north.data)
    expect(none.data?.process).toStrictEqual({ bpmnProcessId: "pulse-label" })
    expect(none.data?.rows.map(({ definition }) => definition.tenantId)).toStrictEqual([undefined])
    expect(north.data?.process).toStrictEqual({
      bpmnProcessId: "pulse-label",
      tenantId: WORLD_TENANT.north,
    })
    expect(north.data?.rows.map(({ id }) => id)).toStrictEqual([tenantWorld.instanceIds["LBL-N-1"]])
  })

  it("reads no version on a later page that names its tenant, which counts nothing", async () => {
    const { data, versions } = await screenOf<ProcessInstanceListData>({
      screen: "instances",
      scope: "all",
      processDefinitionKey: "pulse-label",
      tenantId: WORLD_TENANT.south,
      after: "1",
    })

    expect(data?.rows.map(({ id }) => id)).toStrictEqual([tenantWorld.instanceIds["LBL-S-2"]])
    expect(data?.counts).toBeNull()
    expect(versions).toStrictEqual([])
  })

  it("is refused where the tenant deploys no version of the key, before it lists", async () => {
    const { error, asked } = await screenOf({
      screen: "instances",
      scope: "all",
      processDefinitionKey: "pulse-order",
      tenantId: WORLD_TENANT.north,
    })

    expect(error).toContain('Process "pulse-order" has no version in tenant "pulse-north"')
    expect(asked).toStrictEqual([])
  })
})

describe("a process's incident list across its versions", () => {
  it("lists the open incidents of the process in its tenant, without the engine's processes", async () => {
    const { data, asked } = await screenOf<IncidentListData>({
      screen: "incidents",
      processDefinitionKey: "pulse-label",
      tenantId: WORLD_TENANT.south,
    })

    expect(INCIDENT_LIST_FORM.parse(data)).toStrictEqual(data)
    expect(data?.process).toStrictEqual({
      bpmnProcessId: "pulse-label",
      tenantId: WORLD_TENANT.south,
    })
    expect(data?.rows.map(({ instanceId }) => instanceId).sort()).toStrictEqual(
      [tenantWorld.instanceIds["LBL-S-1"], tenantWorld.instanceIds["LBL-S-2"]].sort(),
    )
    expect(data?.processes).toBeNull()
    expect(asked).toStrictEqual([{ bpmnProcessId: "pulse-label", tenantId: WORLD_TENANT.south }])
  })

  it("lists the whole engine's and names no process where none is asked, as before", async () => {
    const { data, asked } = await screenOf<IncidentListData>({ screen: "incidents" })

    expect(data).not.toHaveProperty("process")
    expect(data?.processes).not.toBeNull()
    expect(asked).toStrictEqual([{}])
  })
})

describe("a process's job list and task list across its versions", () => {
  it.each(["jobs", "tasks"])(
    "lists the %s of the process its key names alone, else of the first tenant's by id",
    async (screen) => {
      const args = { screen, processDefinitionKey: "pulse-label" }
      const none = await screenOf<JobListData | TaskListData>(args)
      const north = await screenOf<JobListData | TaskListData>(args, true)

      const scope = { bpmnProcessId: "pulse-label", tenantId: null }
      expect(none.asked).toStrictEqual([scope])
      expect(none.data?.scope).toStrictEqual(scope)
      expect(north.asked).toStrictEqual([{ ...scope, tenantId: WORLD_TENANT.north }])
      expect(north.data?.scope).toStrictEqual({ ...scope, tenantId: WORLD_TENANT.north })
    },
  )
})

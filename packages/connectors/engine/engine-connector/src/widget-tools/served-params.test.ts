/**
 * What a server offers of the cockpit's ids and the feeds of its lists follows the engines it
 * serves (#767, slice C3): `engine_open_cockpit` names under each id only the served routes that
 * take it (`servedDescription`), so a server of clusters alone names no route it does not offer,
 * the jobs' feed (#841 J4) lists a cluster's cursor (`after`) only where a cluster is served, so
 * the Camunda 7 surface stays as it was, and the instance list's feed lists it on every server,
 * since a list by an exact business key or variable conditions pages by it on Camunda 7 too (#980).
 */

import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { EngineEntry } from "../engine-provider.js"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { createPlugin } from "../plugin.js"
import {
  ENGINE_JOBS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../tool-names.js"

const C7: EngineEntry = { id: "shop", baseUrl: "http://127.0.0.1:1/engine-rest" }
const C8: EngineEntry = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" }

type Properties = Record<string, { description?: string } | undefined>

/** The properties each tool's input lists on a server of `engines`, by the tool's name. */
function inputsOn(engines: EngineEntry[]) {
  const registry = createEngineRegistry(engines, () => vi.fn() as unknown as Client, {
    contractRuntime: () => () => expect.fail("no read"),
  })
  const recording = recordingModuleServer()
  createPlugin({ engines, toolset: "read-only" }, registry).register(recording.server)
  return (name: string): Properties => {
    const schema = recording.tool(name).config.inputSchema as z.ZodType
    return (z.toJSONSchema(schema, { io: "input" }) as { properties: Properties }).properties
  }
}

describe("what a server offers of the cockpit's ids and the instance list's feed", () => {
  it.each([
    ["Camunda 7 alone", [C7], "process-detail (required), process-instances, jobs."],
    ["Camunda 7 beside a cluster", [C7, C8], "process-detail (required), process-instances, jobs."],
    ["clusters alone", [C8], "process-detail (required), process-instances, jobs."],
  ] as const)("on %s names the served routes that take a key", (_, engines, words) => {
    const cockpit = inputsOn([...engines])(ENGINE_OPEN_COCKPIT)
    expect(cockpit.processDefinitionKey?.description).toBe(words)
  })

  it("on clusters alone names every id, since every route of one engine is offered", () => {
    const cockpit = inputsOn([C8])(ENGINE_OPEN_COCKPIT)
    // A cause (C7) takes its activity, its type and its message signature, an incident by its id
    // (opened at its instance, C7) its id, the jobs (#841 J4) their failedOnly and a key's tenant
    // (onlyTenant), as a cluster's reads narrow them.
    expect(Object.keys(cockpit)).toEqual([
      "view",
      "processDefinitionKey",
      "businessKey",
      "variables",
      "tenantId",
      "onlyTenant",
      "focus",
      "activityId",
      "incidentType",
      "messageSignature",
      "processInstanceId",
      "incidentId",
      "failedOnly",
      "board",
      "engine",
    ])
    expect(cockpit.processInstanceId?.description).toBe("instance-detail, history (required).")
    expect(cockpit.incidentId?.description).toBe("incident-detail (required).")
    expect(cockpit.onlyTenant?.description).toBe("jobs: in this tenant, null: in none.")
    expect(cockpit.board?.description).toBe("board (required): its id in engine_list_engines.")
  })

  it.each([
    ["Camunda 7 alone", [C7], false],
    ["Camunda 7 beside a cluster", [C7, C8], true],
    ["clusters alone", [C8], true],
  ] as const)(
    "on %s lists the cursor of the jobs' feed only beside a cluster",
    (_, engines, cursor) => {
      const feed = inputsOn([...engines])(ENGINE_JOBS_DATA)
      expect("after" in feed).toBe(cursor)
      expect(feed.firstResult).toBeDefined()
    },
  )

  it.each([
    ["Camunda 7 alone", [C7]],
    ["Camunda 7 beside a cluster", [C7, C8]],
    ["clusters alone", [C8]],
  ] as const)(
    "on %s lists the instance list's cursor and its conditions, which page by it",
    (_, engines) => {
      const feed = inputsOn([...engines])(ENGINE_PROCESS_INSTANCES_DATA)
      expect(Object.keys(feed)).toEqual(
        expect.arrayContaining(["after", "businessKey", "variables"]),
      )
      expect(feed.firstResult).toBeDefined()
    },
  )
})

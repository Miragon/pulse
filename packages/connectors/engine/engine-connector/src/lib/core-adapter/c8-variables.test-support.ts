/**
 * An instance's own variables on the MCP server's Camunda 8 suite (c8-runtime.engine.test.ts, #841
 * M3), read through `engine_get_process_instance_variables` as the model calls it: the world's
 * running ORD-1002 and ended ORD-1003 by their keys, each its own variables with no type and its
 * values parsed, as the kit's world holds them; and, on an instance of c8-core's `pulse-waits`
 * started with a string and an object past the longest preview a secondary storage keeps by
 * default, both listed cut and marked, the string its own characters and the object its JSON's
 * start, each read whole by its name. It deploys and starts what it reads itself, after every
 * other read of the world, since `pulse-waits` is a process of its own.
 */

import fs from "node:fs"
import type { C8SeedEngine } from "@miragon/pulse-c8-core/testing"
import type { SeededWorld } from "@miragon/pulse-engine-core/testing"
import { expect } from "vitest"
import { ENGINE_GET_PROCESS_INSTANCE_VARIABLES } from "../../tool-names.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

const LONGEST_DEFAULT_PREVIEW_OF_A_SECONDARY_STORAGE = 8_191
const LONG_TEXT = "n".repeat(LONGEST_DEFAULT_PREVIEW_OF_A_SECONDARY_STORAGE * 2 + 1)
const LONG_VALUES = { note: LONG_TEXT, order: { lines: LONG_TEXT } }
const BOUNDARY = "pulse-c8-variables"
const SETTLED_WITHIN_MS = 120_000

type Variables = Record<string, { type: null; value: unknown; truncated?: true }>

/** The JSON a seed request answers, or its failure. */
async function seedCall<Body>(
  engine: C8SeedEngine,
  path: string,
  headers: Record<string, string>,
  body: string,
): Promise<Body> {
  const answer = await engine.send(`${engine.url}${path}`, { method: "POST", headers, body })
  const text = await answer.text()
  if (!answer.ok) throw new Error(`POST ${path}: HTTP ${answer.status} ${text}`)
  return JSON.parse(text) as Body
}

/** Deploys c8-core's `pulse-waits` in the default tenant and starts it with the long values. */
async function startWithLongValues(engine: C8SeedEngine): Promise<string> {
  const file = new URL("../../../../../c8/c8-core/world/waits.bpmn", import.meta.url)
  const form = [
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="resources"; filename="waits.bpmn"',
    "Content-Type: application/xml",
    "",
    fs.readFileSync(file, "utf8"),
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="tenantId"',
    "",
    "<default>",
    `--${BOUNDARY}--`,
    "",
  ].join("\r\n")
  const multipart = { "Content-Type": `multipart/form-data; boundary=${BOUNDARY}` }
  const deployed = await seedCall<{
    deployments: Array<{ processDefinition: { processDefinitionKey: string } }>
  }>(engine, "/deployments", multipart, form)
  const definition = deployed.deployments[0]?.processDefinition.processDefinitionKey
  const json = { "Content-Type": "application/json" }
  const started = await seedCall<{ processInstanceKey: string }>(
    engine,
    "/process-instances",
    json,
    JSON.stringify({
      processDefinitionKey: definition,
      tenantId: "<default>",
      variables: { orderId: "ORD-LONG-VALUES", ...LONG_VALUES },
    }),
  )
  return started.processInstanceKey
}

/** What `read` answers once it is defined, polled until the cluster exported it. */
async function until<Result>(what: string, read: () => Promise<Result | undefined>) {
  const deadline = Date.now() + SETTLED_WITHIN_MS
  for (;;) {
    const result = await read().catch(() => undefined)
    if (result !== undefined) return result
    if (Date.now() > deadline) throw new Error(`the cluster did not show ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

/**
 * The world's instances' own variables, and a long string and object past the cluster's preview,
 * listed cut and read whole by their names.
 */
export async function variablesOfCluster(
  read: ClusterRead,
  world: SeededWorld,
  seed: C8SeedEngine,
): Promise<void> {
  const variables = (args: Record<string, unknown>) =>
    read<Variables>(ENGINE_GET_PROCESS_INSTANCE_VARIABLES, args)
  expect(await variables({ processInstanceId: world.instanceIds["ORD-1002"] })).toEqual({
    amount: { type: null, value: 42 },
    dueAt: { type: null, value: "2026-03-15T10:00:00.000Z" },
    giftNote: { type: null, value: null },
    route: { type: null, value: "charge" },
  })
  expect(await variables({ processInstanceId: world.instanceIds["ORD-1003"] })).toEqual({
    route: { type: null, value: "express" },
  })
  const processInstanceId = await startWithLongValues(seed)
  const listed = await until("the long values exported", async () => {
    const answer = await variables({ processInstanceId })
    return Object.keys(LONG_VALUES).every((name) => name in answer) ? answer : undefined
  })
  for (const name of Object.keys(LONG_VALUES) as Array<keyof typeof LONG_VALUES>) {
    // A string cut shows its own characters, an object its JSON's start, as Camunda 7's cut does.
    const stored = LONG_VALUES[name]
    const shown = typeof stored === "string" ? stored : JSON.stringify(stored)
    const { value, truncated } = listed[name]
    expect(truncated, name).toBe(true)
    expect(String(value).length, name).toBeLessThanOrEqual(2_000)
    expect(shown.startsWith(String(value)), name).toBe(true)
    expect(await variables({ processInstanceId, variableName: name })).toEqual({
      [name]: { type: null, value: LONG_VALUES[name] },
    })
  }
  expect(listed.orderId).toEqual({ type: null, value: "ORD-LONG-VALUES" })
}

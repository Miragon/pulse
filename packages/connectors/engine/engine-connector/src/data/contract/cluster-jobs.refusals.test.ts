/**
 * What the cockpit's jobs of a Camunda 8 cluster cannot answer, its cursor and its floor (slice J4
 * of #841): an offset past the first page or beside the cursor (`firstResult`) and a page of
 * another size than 50 are refused with words before anything is read, never dropped, and a
 * Camunda 7 engine's jobs refuse a cluster's cursor (`after`) alike; the list pages by the cursor
 * of the page before, a later page read anew with its counts; its first page stands on the floor
 * of 30 s per engine and arguments every caller shares.
 */

import { describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import {
  type JobFilter,
  PageCursor,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { createEngineRegistry } from "../../lib/engine/resolve-engine.js"
import { createPlugin } from "../../plugin.js"
import { ENGINE_JOBS_DATA } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import type { JobPanelData } from "../../view-models.js"

const CLUSTER = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" as const }
const SHOP = { id: "shop", baseUrl: "http://127.0.0.1:1/engine-rest" }

/** The jobs' feed on a server of the cluster and a Camunda 7 engine, whose client asks nothing. */
function serverOver(runtime: () => ProcessRuntime) {
  const built = vi.fn(runtime)
  const client = vi.fn()
  const engines = [CLUSTER, SHOP]
  const registry = createEngineRegistry(engines, () => client as unknown as Client, {
    contractRuntime: () => built,
  })
  const recording = recordingModuleServer()
  createPlugin({ engines, toolset: "read-only" }, registry).register(recording.server)
  const tool = recording.tool(ENGINE_JOBS_DATA)
  const call = async (args: Record<string, unknown>) => {
    const result = (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
      isError?: boolean
      content: Array<{ text?: string }>
    }
    return result.isError === true
      ? { error: result.content[0]?.text ?? "" }
      : { data: feedPayload<JobPanelData>(result) }
  }
  return { call, built, client }
}

/** The kit's read world beside its job world, each read it is asked recorded by its name. */
function recorded(patch: Partial<ProcessRuntime> = {}) {
  const reads: Array<readonly [string, JobFilter, PageRequest?]> = []
  const engine = new PatchedRuntime(new FakeEngine(FakeWorld.seedWithJobs().state), patch)
  const runtime = new PatchedRuntime(engine, {
    searchJobs: (filter, page) => {
      reads.push(["searchJobs", filter, page])
      return engine.searchJobs(filter, page)
    },
    countJobs: (filter) => {
      reads.push(["countJobs", filter])
      return engine.countJobs(filter)
    },
  })
  return { reads, runtime: () => runtime }
}

describe("what the jobs of a Camunda 8 cluster refuse", () => {
  it.each([
    [{ firstResult: 50 }, "pages its jobs by the cursor of the page before"],
    [{ firstResult: 0, after: "1" }, "pages its jobs by the cursor of the page before"],
    [{ maxResults: 20 }, "lists its jobs 50 a page: maxResults is 50 or left out"],
  ])("refuses %j with words, reading nothing", async (args, words) => {
    const { call, built } = serverOver(() => new FakeEngine(FakeWorld.seed().state))
    const answer = await call({ engine: "c8", ...args })
    expect(answer.error).toMatch(/^\[unsupported\] Engine "c8" is a Camunda 8 cluster, which /)
    expect(answer.error).toContain(words)
    expect(built).not.toHaveBeenCalled()
  })

  it("takes the first page as the cockpit asks for it: from the first row, 50 a page", async () => {
    const { call } = serverOver(() => new FakeEngine(FakeWorld.seed().state))
    const answer = await call({ engine: "c8", firstResult: 0, maxResults: 50 })
    expect(answer.data).toMatchObject({ engineId: "c8", next: null })
  })

  it("refuses a cluster's cursor on a Camunda 7 engine, asking it nothing", async () => {
    const { call, client, built } = serverOver(() => new FakeEngine(FakeWorld.seed().state))
    const answer = await call({ engine: "shop", after: "1" })
    expect(answer.error).toBe(
      `Engine "shop" pages its jobs by firstResult; after is a Camunda 8 cluster's cursor, so nothing was read.`,
    )
    expect(client).not.toHaveBeenCalled()
    expect(built).not.toHaveBeenCalled()
  })
})

describe("the jobs of a Camunda 8 cluster, page by page", () => {
  it("names the cursor of the page after it, and reads a later page after it with its counts anew", async () => {
    const next = PageCursor("page-2")
    const { reads, runtime } = recorded({
      searchJobs: (filter, page) =>
        new FakeEngine(FakeWorld.seedWithJobs().state)
          .searchJobs(filter, page)
          .then((found) => (page.after === undefined ? { ...found, next } : found)),
    })
    const { call } = serverOver(runtime)
    const first = await call({ engine: "c8", failedOnly: true })
    expect(first.data?.next).toBe("page-2")
    const later = await call({ engine: "c8", failedOnly: true, after: "page-2" })
    expect(later.data).toMatchObject({ next: null, filters: { failedOnly: true } })
    expect(reads).toEqual([
      ["searchJobs", { withoutRetries: true }, { limit: 50 }],
      ["countJobs", {}],
      ["countJobs", { withoutRetries: true }],
      ["searchJobs", { withoutRetries: true }, { limit: 50, after: next }],
      ["countJobs", {}],
      ["countJobs", { withoutRetries: true }],
    ])
  })

  it("keeps its first page and counts 30 s for every caller, by its arguments", async () => {
    const { reads, runtime } = recorded()
    const { call } = serverOver(runtime)
    const first = await call({ engine: "c8" })
    const again = await call({ engine: "c8" })
    expect(again.data).toEqual(first.data)
    expect(reads.filter(([read]) => read === "searchJobs")).toHaveLength(1)
    // Another segment is another answer: read on its own.
    await call({ engine: "c8", failedOnly: true })
    expect(reads.filter(([read]) => read === "searchJobs")).toHaveLength(2)
  })

  it("keeps no later page: each is read anew", async () => {
    const { reads, runtime } = recorded()
    const { call } = serverOver(runtime)
    await call({ engine: "c8", after: "0" })
    await call({ engine: "c8", after: "0" })
    expect(reads.filter(([read]) => read === "searchJobs")).toHaveLength(2)
  })
})

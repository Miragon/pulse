// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ENGINE_VERDICT_FEED } from "../src/screens/engine/verdict-feed.js"
import {
  callsOf,
  ENGINE_SCREEN_FEED,
  engineList,
  engineScreen,
  settled,
  start,
  stopPage,
} from "./page.test-support.js"

/**
 * A drill or Back while an engine's read runs (W2-2 of #691): the start page and an engine's screen
 * read the same of it (its figures, its verdict), so the screen the reader goes to takes the read
 * under way over (widget-shell's reads hold a call their last reader left one macrotask) and the
 * engine is asked once; a read the reader really left is aborted (`engine-lanes.test.tsx`).
 */

afterEach(stopPage)

/** Two Camunda 7 engines, the first of which is slow. */
const LIST = {
  engines: [
    { id: "slow", environment: "prod", dialect: "c7" },
    { id: "prod-a", environment: "prod", dialect: "c7" },
  ],
}

/** A tool's answer as the page's API gives it. */
const answer = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

/** What a call of the start page or an engine's screen answers, `engine` the engine it reads. */
function answerOf(name: string, engine: string): Response {
  if (name === "engine_list_engines") return Response.json(engineList(LIST))
  if (name === ENGINE_SCREEN_FEED) return Response.json(engineScreen(engine))
  return answer({ status: "ok" })
}

/**
 * The server, the engine `slow` answering `feed` only when the test releases it, and the calls the
 * page left (aborted, which the server answers 499).
 */
function slowServer(feed: string) {
  const releases: Array<() => void> = []
  const left: string[] = []
  const call = async (
    body: { name: string; arguments?: Record<string, unknown> },
    signal?: AbortSignal,
  ) => {
    const engine = typeof body.arguments?.engine === "string" ? body.arguments.engine : ""
    if (engine === "slow" && body.name === feed) {
      await new Promise<void>((release) => {
        releases.push(release)
        signal?.addEventListener("abort", () => release())
      })
      if (signal?.aborted === true) left.push(body.name)
    }
    return answerOf(body.name, engine)
  }
  /** Answers every held call of `slow`. */
  const release = async () => {
    await act(async () => {
      for (const next of releases.splice(0)) next()
    })
    await settled()
  }
  return { call, left, release }
}

/** How often the page called `tool` for `engine`. */
const readsOf = (fetch: Parameters<typeof callsOf>[0], tool: string, engine: string) =>
  callsOf(fetch, tool).filter((args) => (args as { engine?: unknown }).engine === engine).length

const engineRow = (engine: string) =>
  within(screen.getByRole("table", { name: "Engines" })).getByRole("row", {
    name: `Engine ${engine}`,
  })

describe("a drill or Back while an engine's read runs", () => {
  it("reads the engine's figures once where the reader drills from the start page into its screen", async () => {
    const server = slowServer(ENGINE_SCREEN_FEED)
    const { fetch } = await start("/app", server)
    await waitFor(() => expect(engineRow("prod-a").textContent).toContain("Stable"))
    await act(async () => fireEvent.click(engineRow("slow")))
    await settled()
    expect(callsOf(fetch, ENGINE_SCREEN_FEED)).toEqual([{ engine: "slow" }, { engine: "prod-a" }])
    await server.release()
    await screen.findByRole("heading", { level: 1, name: "slow" })
    expect(readsOf(fetch, ENGINE_SCREEN_FEED, "slow")).toBe(1)
    expect(server.left).toEqual([])
  })

  it("reads the engine's figures once where the reader goes Back from its screen to the start page", async () => {
    const server = slowServer(ENGINE_SCREEN_FEED)
    const { fetch, browser } = await start("/app/engines/slow", server)
    await waitFor(() => expect(callsOf(fetch, ENGINE_SCREEN_FEED)).toEqual([{ engine: "slow" }]))
    await browser.back("/app")
    await waitFor(() => expect(engineRow("prod-a").textContent).toContain("Stable"))
    await server.release()
    await waitFor(() => expect(engineRow("slow").textContent).toContain("Stable"))
    expect(callsOf(fetch, ENGINE_SCREEN_FEED)).toEqual([{ engine: "slow" }, { engine: "prod-a" }])
    expect(server.left).toEqual([])
  })

  it("reads the engine's verdict once where the reader drills into its screen while it reads", async () => {
    const server = slowServer(ENGINE_VERDICT_FEED)
    const { fetch } = await start("/app", server)
    await waitFor(() => expect(readsOf(fetch, ENGINE_VERDICT_FEED, "slow")).toBe(1))
    await act(async () => fireEvent.click(engineRow("slow")))
    await settled()
    await server.release()
    await screen.findByRole("heading", { level: 1, name: "slow" })
    expect(readsOf(fetch, ENGINE_VERDICT_FEED, "slow")).toBe(1)
    expect(server.left).toEqual([])
  })
})

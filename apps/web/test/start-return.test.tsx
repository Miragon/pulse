// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost, WebApiError, type HostAction } from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ENGINE_SCREEN_FEED } from "../src/screens/engine/engine-feed.js"
import { ENGINE_VERDICT_FEED } from "../src/screens/engine/verdict-feed.js"
import { StartScreen } from "../src/screens/start/start-screen.js"

/**
 * The reader's return to the start page decides per engine, by each engine's own last read, as the
 * search does: an engine whose refusal no retry changes keeps its old failure and is read never
 * again, so it never makes a return read the others again before their own 60 s are up, and an
 * engine still being read neither holds back nor hurries the others (test/start-screen.test.tsx
 * holds the return after 60 s and a return's two events).
 */

const FIRST_READ = new Date("2026-11-19T09:00:00Z").getTime()

const LIST = {
  engines: [
    { id: "prod-a", dialect: "c7" },
    { id: "prod-b", dialect: "c7" },
  ],
  refused: [],
  boards: [],
  refusedBoards: [],
}

const worldOn = (engine: string) => ({ ...WORLD_SCREENS.engine, engine, webApp: null })

beforeEach(() => {
  // Only the clock: the reads and the test's waits keep real timers.
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(FIRST_READ)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderStart(answers: Readonly<Record<string, () => unknown>>) {
  const actions: HostAction[] = []
  render(
    <TestViewHost
      tools={{
        engine_list_engines: LIST,
        [ENGINE_SCREEN_FEED]: ({ engine }: { engine: string }) => answers[engine]?.(),
        [ENGINE_VERDICT_FEED]: { status: "ok" },
      }}
      onHostAction={(action) => actions.push(action)}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <StartScreen navigate={vi.fn()} replace={vi.fn()} />
    </TestViewHost>,
  )
  return (engine: string) =>
    actions.filter(
      (action) =>
        action.type === "callTool" &&
        action.name === ENGINE_SCREEN_FEED &&
        action.args.engine === engine,
    ).length
}

/** `seconds` after the first read, the window gets focus again; a read it starts reaches the host. */
async function returnAfter(seconds: number) {
  vi.setSystemTime(FIRST_READ + seconds * 1000)
  await act(async () => {
    fireEvent.focus(window)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

describe("the reader's return to the start page, per engine", () => {
  it("never reads the others again before their 60 s for an engine refused for good", async () => {
    const reads = renderStart({
      "prod-a": () => worldOn("prod-a"),
      "prod-b": () => {
        throw new WebApiError(401, { code: "signed_out", message: "No session." })
      },
    })
    await screen.findByRole("table", { name: "Engines" })
    await waitFor(() => expect(reads("prod-b")).toBe(1))

    await returnAfter(61)
    await waitFor(() => expect(reads("prod-a")).toBe(2))

    await returnAfter(70)
    expect(reads("prod-a")).toBe(2)
    expect(reads("prod-b")).toBe(1)
  })

  it("reads only the engines read more than 60 s ago while another one is still read", async () => {
    const reads = renderStart({
      "prod-a": () => worldOn("prod-a"),
      "prod-b": () => new Promise<never>(() => {}),
    })
    await waitFor(() => expect(reads("prod-a")).toBe(1))
    await waitFor(() => expect(reads("prod-b")).toBe(1))

    await returnAfter(10)
    expect(reads("prod-a")).toBe(1)

    await returnAfter(61)
    await waitFor(() => expect(reads("prod-a")).toBe(2))
    expect(reads("prod-b")).toBe(1)
  })
})

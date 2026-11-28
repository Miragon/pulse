// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost, type HostAction } from "@miragon/pulse-widget-shell/widgets"
import type { FindScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { FIND_FEED } from "../src/screens/search/search-reads.js"
import { SearchScreen } from "../src/screens/search/search-screen.js"

/**
 * The search reads again when the reader returns to it after more than 60 s, as the engine screen
 * does (step 25 of #670): each engine it searched once by its own last read, its window focused or
 * its tab shown again, nothing before, never an engine whose refusal no retry changes, and an
 * engine still being read neither holds back nor hurries the others. Within the server's floor of
 * 30 s per caller and text such a read costs the engine nothing.
 */

const FIRST_READ = new Date("2026-11-28T09:00:00Z").getTime()

const LIST = {
  engines: [
    { id: "prod-a", dialect: "c7" },
    { id: "c8-dev", dialect: "c8" },
  ],
  refused: [],
}

const foundOn = (engine: string): FindScreenData => ({ ...WORLD_SCREENS.find, engine })

beforeEach(() => {
  // Only the clock: the reads and the test's waits keep real timers.
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(FIRST_READ)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderSearch(answers: Readonly<Record<string, unknown>>) {
  const actions: HostAction[] = []
  render(
    <TestViewHost
      tools={{
        engine_list_engines: LIST,
        [FIND_FEED]: ({ engine }: { engine: string }) => {
          const answer = answers[engine]
          return typeof answer === "function" ? (answer as () => unknown)() : answer
        },
      }}
      onHostAction={(action) => actions.push(action)}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <SearchScreen
        text="ORD-1003"
        navigate={vi.fn()}
        replace={vi.fn()}
        entry={{ seen: () => true, markSeen: vi.fn() }}
      />
    </TestViewHost>,
  )
  return () =>
    actions.flatMap((action) =>
      action.type === "callTool" && action.name === FIND_FEED ? [action.args] : [],
    )
}

/** How often the search read `engine`. */
const readsOf = (reads: ReturnType<typeof renderSearch>, engine: string) =>
  reads().filter((args) => args.engine === engine).length

/** Lets a read the return started reach the host, where one was started. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

/** `seconds` after the first read, the window gets focus again. */
async function returnAfter(seconds: number) {
  vi.setSystemTime(FIRST_READ + seconds * 1000)
  await act(async () => {
    fireEvent.focus(window)
  })
}

describe("the reader's return to the search", () => {
  it("reads every engine again after 60 s, never before", async () => {
    const reads = renderSearch({ "prod-a": foundOn("prod-a"), "c8-dev": foundOn("c8-dev") })
    await screen.findByRole("table", { name: "Found instances" })
    expect(reads()).toHaveLength(2)

    await returnAfter(59)
    expect(reads()).toHaveLength(2)

    await returnAfter(61)
    await waitFor(() => expect(reads()).toHaveLength(4))
    expect(reads().slice(2)).toEqual([
      { engine: "prod-a", text: "ORD-1003" },
      { engine: "c8-dev", text: "ORD-1003" },
    ])
    expect(screen.getByRole("table", { name: "Found instances" })).toBeTruthy()
  })

  it("never reads an engine again whose refusal no retry changes", async () => {
    const refused = {
      isError: true,
      content: [{ type: "text", text: "[ENGINE_PROFILE_REFUSED] c8-dev is refused" }],
    }
    const reads = renderSearch({ "prod-a": foundOn("prod-a"), "c8-dev": refused })
    await screen.findByRole("table", { name: "Found instances" })
    await waitFor(() => expect(reads().filter(({ engine }) => engine === "c8-dev")).toHaveLength(1))

    await returnAfter(61)
    await waitFor(() => expect(reads().filter(({ engine }) => engine === "prod-a")).toHaveLength(2))
    expect(reads().filter(({ engine }) => engine === "c8-dev")).toHaveLength(1)

    // 9 s after prod-a's last read: the refusal's old failure reads nothing again.
    await returnAfter(70)
    await settle()
    expect(readsOf(reads, "prod-a")).toBe(2)
    expect(readsOf(reads, "c8-dev")).toBe(1)
  })

  it("reads only the engines that answered more than 60 s ago while another one is still read", async () => {
    const reads = renderSearch({
      "prod-a": foundOn("prod-a"),
      "c8-dev": () => new Promise<never>(() => {}),
    })
    await screen.findByRole("table", { name: "Found instances" })
    await waitFor(() => expect(readsOf(reads, "c8-dev")).toBe(1))

    await returnAfter(10)
    await settle()
    expect(readsOf(reads, "prod-a")).toBe(1)

    await returnAfter(61)
    await waitFor(() => expect(readsOf(reads, "prod-a")).toBe(2))
    expect(readsOf(reads, "c8-dev")).toBe(1)
  })
})

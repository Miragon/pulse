// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createViewQueryClient, TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED, INSTANCE_SCREEN_FEED } from "../src/screens/instance/instance-feed.js"
import { InstanceScreen } from "../src/screens/instance/instance-screen.js"
import { INSTANCES_FEED, PROCESS_SCREEN_FEED } from "../src/screens/process/process-feed.js"
import { ProcessScreen } from "../src/screens/process/process-screen.js"
import { reset } from "./bpmn-viewer.test-support.js"

/**
 * How often the process screen, its instance list and the instance screen read a feed that keeps
 * failing, under the page's own query client: as often as every other read of the page (the view
 * runtime's rule: once for an engine that is misconfigured, twice for one that is down, so the
 * screen says so within two seconds, else TanStack's three retries), and once for a refusal of the
 * screen's own.
 */

vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./bpmn-viewer.test-support.js")).FakeViewer,
}))

beforeEach(() => {
  reset()
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const process = (
  <ProcessScreen
    engine="prod-a"
    process={{ key: "pulse-order" }}
    filter={{ scope: "running" }}
    navigate={() => {}}
    onFilter={() => {}}
    onVersion={() => {}}
  />
)

const instance = (
  <InstanceScreen engine="prod-a" instance="pi-1" navigate={() => {}} onTab={() => {}} />
)

const READS: ReadonlyArray<
  readonly [name: string, feed: string, screen: ReactNode, refusal: string]
> = [
  [
    "the process screen",
    PROCESS_SCREEN_FEED,
    process,
    '[UNKNOWN_PROCESS] Process "pulse-order" has no version on engine "prod-a".',
  ],
  [
    "the process screen's instance list",
    INSTANCES_FEED,
    process,
    '[REFUSED_CONDITION] Engine "prod-a" takes at most 3 variable conditions.',
  ],
  [
    "the instance screen",
    INSTANCE_SCREEN_FEED,
    instance,
    '[UNKNOWN_INSTANCE] Instance "pi-1" is not on engine "prod-a".',
  ],
]

/** How often `screen` reads `feed`, which fails with `text` each time, until it gives up. */
async function readsOf(screen: ReactNode, feed: string, text: string): Promise<number> {
  let reads = 0
  render(
    <TestViewHost
      client={createViewQueryClient()}
      tools={{
        [PROCESS_SCREEN_FEED]: { ...WORLD_SCREENS.process, webApp: null },
        [INSTANCES_FEED]: WORLD_SCREENS.instanceList,
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-order:2", bpmnXml: null },
        [feed]: () => {
          reads += 1
          return { isError: true, content: [{ type: "text", text }] }
        },
      }}
      locale="en"
      writes={false}
      followUp="none"
      startPage="/app"
    >
      {screen}
    </TestViewHost>,
  )
  // TanStack's three retries wait 1, 2 and 4 s.
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  return reads
}

describe.each(READS)("%s, its read failing", (_name, feed, screen, refusal) => {
  it.each([
    ["an engine that is down once more", "[503] Service Unavailable (engine prod-a)", 2],
    ["a connection refused once more", "engine prod-a unreachable (ECONNREFUSED)", 2],
    [
      "a misconfigured engine never again",
      "[misconfigured] Pulse reads Camunda 8.9 or newer. This cluster runs 8.8.12. (engine prod-a)",
      1,
    ],
    [
      "an engine too slow three times more",
      "engine prod-a did not respond within 30000 ms (timeout)",
      4,
    ],
    ["a failure it cannot name three times more", "Something unexpected happened", 4],
    ["a refusal of its own never again", refusal, 1],
    [
      "a refused profile never again",
      '[ENGINE_PROFILE_REFUSED] Engine "prod-a" is not used: its profile is refused.',
      1,
    ],
  ])("reads %s", async (_what, text, reads) => {
    expect(await readsOf(screen, feed, text)).toBe(reads)
  })
})

// @vitest-environment happy-dom
import type { ReactNode } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createTestQueryClient,
  type HostAction,
  type QueryClient,
  TestViewHost,
} from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ENGINE_SCREEN_FEED, isPastTheCap } from "../src/screens/engine/engine-feed.js"
import { EngineScreen } from "../src/screens/engine/engine-screen.js"
import { ENGINE_VERDICT_FEED } from "../src/screens/engine/verdict-feed.js"
import { StartScreen } from "../src/screens/start/start-screen.js"

/**
 * A Camunda 8 cluster past its cap of 10,000 processes with running instances (owner decision B of
 * #941): its engine screen's figures fail there under the feed's own code (`[PAST_THE_CAP]`, the
 * engine module's screen-feeds.ts), while the verdict feed still judges the cluster as the
 * server's status tool does, so the start page's row and the engine screen's bar show that verdict
 * once the figures failed, never beside their read, and the failure is said as before. Any other
 * failure of the figures asks no verdict (start-verdicts.test.tsx, engine-screen.test.tsx).
 */

afterEach(cleanup)

const CLUSTER = "c8-big"

/** A Camunda 7 engine beside the cluster. */
const LIST = {
  engines: [
    { id: "prod-a", dialect: "c7" },
    { id: CLUSTER, dialect: "c8" },
  ],
}

/** A failure as the feed's result says it. */
const failure = (text: string) => ({ isError: true, content: [{ type: "text", text }] })

/** The engine screen feed's failure past the cluster's cap. */
const PAST_THE_CAP = failure(
  `[PAST_THE_CAP] The cluster holds more than 10,000 processes with running instances, more than Pulse reads at once. (engine ${CLUSTER})`,
)

/** The same words after the contract's code, as the model's screen leads them. */
const UNEXPECTED = failure(
  `[unexpectedResponse] The cluster holds more than 10,000 processes with running instances, more than Pulse reads at once. (engine ${CLUSTER})`,
)

/** The engine screen of `engine` as its feed answers: the kit world's under its name. */
const worldOn = (engine: string) => ({ ...WORLD_SCREENS.engine, engine, webApp: null })

/** A promise the test settles, and its settle. */
function held() {
  let settle!: (value: unknown) => void
  const promise = new Promise<unknown>((resolve) => {
    settle = resolve
  })
  return { promise, settle }
}

/** A query client as the page's, retrying a failed read once and at once. */
function retryingClient(): QueryClient {
  const client = createTestQueryClient()
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retry: 1, retryDelay: 0 },
  })
  return client
}

/** The page's host over `tools`, its calls of `engine` in order. */
function renderOver(
  tools: Record<string, unknown>,
  children: ReactNode,
  { client, locale = "en" }: { client?: QueryClient; locale?: string } = {},
) {
  const actions: HostAction[] = []
  render(
    <TestViewHost
      tools={tools}
      {...(client === undefined ? {} : { client })}
      onHostAction={(action) => actions.push(action)}
      locale={locale}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      {children}
    </TestViewHost>,
  )
  return (engine: string) =>
    actions.flatMap((action) =>
      action.type === "callTool" && action.args.engine === engine ? [action.name] : [],
    )
}

/**
 * The start page over `figures` and `verdicts`, which answer each read of an engine's figures and
 * of its verdict; its calls of an engine in order.
 */
function renderStart(
  figures: (engine: string) => unknown,
  verdicts: (engine: string) => unknown,
  locale = "en",
) {
  return renderOver(
    {
      engine_list_engines: LIST,
      [ENGINE_SCREEN_FEED]: ({ engine }: { engine: string }) => figures(engine),
      [ENGINE_VERDICT_FEED]: ({ engine }: { engine: string }) => verdicts(engine),
    },
    <StartScreen navigate={vi.fn()} replace={vi.fn()} />,
    { client: retryingClient(), locale },
  )
}

/** The cells of an engine's row of the engine table, by their text. */
const rowOf = (engine: string) =>
  Array.from(
    within(screen.getByRole("table", { name: "Engines" }))
      .getByRole("row", { name: `Engine ${engine}` })
      .querySelectorAll("td"),
    (cell) => cell.textContent,
  )

/** The state an engine's State cell shows, none for a dash. */
const stateOf = (engine: string) =>
  within(screen.getByRole("table", { name: "Engines" }))
    .getByRole("row", { name: `Engine ${engine}` })
    .querySelector<HTMLElement>('[data-part="engine-verdict"]')
    ?.getAttribute("data-state")

/** Lets the page's effects and the fake's answers run. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)))

describe("the feed's failure past a cluster's cap", () => {
  it("is the one its code leads, never the same words after another code", () => {
    const thrown = (result: { content: { text: string }[] }) => new Error(result.content[0]?.text)
    expect(isPastTheCap(thrown(PAST_THE_CAP))).toBe(true)
    expect(isPastTheCap(thrown(UNEXPECTED))).toBe(false)
    expect(isPastTheCap(new Error(`An engine says [PAST_THE_CAP]`))).toBe(false)
    expect(isPastTheCap("[PAST_THE_CAP] not an error")).toBe(false)
    expect(isPastTheCap(null)).toBe(false)
  })
})

describe("a cluster past its cap on the start page", () => {
  it("shows its verdict once its figures failed there, read after their retry, the failure said in its strip", async () => {
    const calls = renderStart(
      (engine) => (engine === CLUSTER ? PAST_THE_CAP : worldOn(engine)),
      (engine) => ({ status: engine === CLUSTER ? "warning" : "ok" }),
    )
    await waitFor(() => expect(stateOf(CLUSTER)).toBe("warning"))
    expect(calls(CLUSTER)).toEqual([ENGINE_SCREEN_FEED, ENGINE_SCREEN_FEED, ENGINE_VERDICT_FEED])
    expect(rowOf(CLUSTER)).toEqual([
      `${CLUSTER}not read`,
      "Degraded",
      "—not read",
      "—not read",
      "—not read",
      "—not read",
      "—not read",
    ])
    expect(screen.getByText(`${CLUSTER} couldn't be read`)).toBeTruthy()
    expect(stateOf("prod-a")).toBe("ok")
  })

  it("never reads it beside its figures' read, and says it loads meanwhile", async () => {
    const slow = held()
    const calls = renderStart(
      (engine) => (engine === CLUSTER ? slow.promise : worldOn(engine)),
      () => ({ status: "critical" }),
    )
    await waitFor(() => expect(stateOf("prod-a")).toBe("critical"))
    await settle()
    expect(calls(CLUSTER)).toEqual([ENGINE_SCREEN_FEED])
    await act(async () => slow.settle(PAST_THE_CAP))
    await waitFor(() => expect(stateOf(CLUSTER)).toBe("critical"))
    expect(calls(CLUSTER).at(-1)).toBe(ENGINE_VERDICT_FEED)
    expect(calls(CLUSTER).filter((name) => name === ENGINE_VERDICT_FEED)).toHaveLength(1)
  })

  it("reads it again after each new failure there on the Refresh, never after another one", async () => {
    let figures: unknown = PAST_THE_CAP
    let verdict = "warning"
    const calls = renderStart(
      (engine) => (engine === CLUSTER ? figures : worldOn(engine)),
      (engine) => ({ status: engine === CLUSTER ? verdict : "ok" }),
    )
    await waitFor(() => expect(stateOf(CLUSTER)).toBe("warning"))
    verdict = "critical"
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(stateOf(CLUSTER)).toBe("critical"))
    expect(calls(CLUSTER)).toEqual([
      ENGINE_SCREEN_FEED,
      ENGINE_SCREEN_FEED,
      ENGINE_VERDICT_FEED,
      ENGINE_SCREEN_FEED,
      ENGINE_SCREEN_FEED,
      ENGINE_VERDICT_FEED,
    ])
    figures = failure(`[unreachable] connection to engine ${CLUSTER} failed (engine ${CLUSTER})`)
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(stateOf(CLUSTER)).toBeUndefined())
    await settle()
    expect(calls(CLUSTER).filter((name) => name === ENGINE_VERDICT_FEED)).toHaveLength(2)
    expect(rowOf(CLUSTER)[1]).toBe("—not read")
  })

  it("asks no verdict where the figures fail otherwise, the same words after another code too", async () => {
    const calls = renderStart(
      (engine) => (engine === CLUSTER ? UNEXPECTED : worldOn(engine)),
      () => ({ status: "ok" }),
    )
    expect(await screen.findByText(`${CLUSTER} couldn't be read`)).toBeTruthy()
    await waitFor(() => expect(calls(CLUSTER)).toHaveLength(2))
    await settle()
    expect(calls(CLUSTER)).not.toContain(ENGINE_VERDICT_FEED)
    expect(rowOf(CLUSTER)[1]).toBe("—not read")
  })

  it("speaks German", async () => {
    renderStart(
      (engine) => (engine === CLUSTER ? PAST_THE_CAP : worldOn(engine)),
      () => ({ status: "critical" }),
      "de",
    )
    await waitFor(() => expect(stateOf(CLUSTER)).toBe("critical"))
    expect(rowOf(CLUSTER)[1]).toBe("Kritisch")
    expect(screen.getByText(`${CLUSTER} konnte nicht gelesen werden`)).toBeTruthy()
  })
})

describe("a cluster past its cap on its engine screen", () => {
  /** The engine screen of the cluster over `feed` and `verdict`; its calls in order. */
  const renderScreen = (feed: unknown, verdict: unknown, locale = "en") =>
    renderOver(
      { [ENGINE_SCREEN_FEED]: feed, [ENGINE_VERDICT_FEED]: verdict },
      <EngineScreen
        engine={CLUSTER}
        navigate={vi.fn()}
        filter={{ scope: "all" }}
        onFilter={vi.fn()}
        verdict
      />,
      { locale },
    )

  /** The verdict badge in the screen's bar, none while it shows none. */
  const badge = () =>
    document.querySelector<HTMLElement>(
      '[data-slot=view-bar] [data-part="engine-verdict"] [data-slot=status-badge]',
    )

  it("shows the verdict in its bar over the failure the screen says, read once after it", async () => {
    const calls = renderScreen(PAST_THE_CAP, { status: "critical" })
    const alert = await screen.findByRole("alert")
    expect(within(alert).getByText(`The processes of ${CLUSTER} couldn't be loaded`)).toBeTruthy()
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy()
    await waitFor(() => expect(badge()?.textContent).toBe("Critical"))
    expect(badge()?.getAttribute("data-tone")).toBe("danger")
    expect(calls(CLUSTER)).toEqual([ENGINE_SCREEN_FEED, ENGINE_VERDICT_FEED])
  })

  it("reads both again on Try again, and speaks German", async () => {
    const calls = renderScreen(PAST_THE_CAP, { status: "ok" }, "de")
    await waitFor(() => expect(badge()?.textContent).toBe("Stabil"))
    fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }))
    await waitFor(() => expect(calls(CLUSTER)).toHaveLength(4))
    await waitFor(() => expect(badge()?.textContent).toBe("Stabil"))
    expect([...calls(CLUSTER)].sort()).toEqual([
      ENGINE_SCREEN_FEED,
      ENGINE_SCREEN_FEED,
      ENGINE_VERDICT_FEED,
      ENGINE_VERDICT_FEED,
    ])
  })

  it("shows none and asks none where the screen fails otherwise", async () => {
    const calls = renderScreen(UNEXPECTED, { status: "ok" })
    await screen.findByRole("alert")
    await settle()
    expect(badge()).toBeNull()
    expect(calls(CLUSTER)).toEqual([ENGINE_SCREEN_FEED])
  })
})

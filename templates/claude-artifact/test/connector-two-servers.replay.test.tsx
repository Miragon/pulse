// @vitest-environment happy-dom
import { act } from "react"
import { screen, waitFor, within } from "@testing-library/react"
import { CountFigure, formatCount, KpiGrid, KpiGridSkeleton, SectionState } from "@miragon/pulse-ui"
import { setFormatLocale } from "@miragon/pulse-ui/format"
import {
  ARTIFACT_PAGE_HINTS,
  mountClaudeArtifact,
} from "@miragon/pulse-widget-shell/claude-artifact"
import {
  createTestQueryClient,
  describePageFailure,
  PageCallError,
  PageGate,
  playRecording,
  useSectionRead,
} from "@miragon/pulse-widget-shell/widgets"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import type { Fixture } from "../fixtures/fixture.ts"
import { replayOptionsOf } from "../fixtures/replay.ts"
import { ConnectorApp } from "../src/connector-app.tsx"
import { translateConnector, useConnectorT } from "../src/connector-messages.ts"
import { readNow } from "../src/data/connector-reads.ts"
import { CONNECTOR_NAME } from "../src/page.config.ts"
import { removeCopies } from "./page-copy.ts"
import {
  desksEnv,
  KEY,
  record,
  SECOND_DESK,
  startDesks,
  TWO_DESKS,
  twoDeskCopy,
  writtenIn,
} from "./two-desks.ts"

/**
 * A page over two connectors on its recording (test/two-desks.ts: the template's `connector` page,
 * its sections behind the page's gate of its own connector, and a second support desk's open
 * tickets beside them behind a gate of their own), recorded by `pnpm record` against both desks
 * and replayed as `pnpm dev` replays it (fixtures/replay.ts): each connector's sections show its
 * own numbers, and a failure of one connector, a refusal or a tool's error, fails its sections
 * alone in words that name it.
 */

let recording: Fixture | undefined

afterAll(removeCopies)

let unmount: (() => void) | undefined

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.replaceChildren()
  setFormatLocale(undefined)
})

const en = (key: Parameters<typeof translateConnector>[1]) => translateConnector("en", key)

/** The second desk's open tickets, read on its own connector. */
function SecondDeskSection({ pageKey }: { readonly pageKey: string }) {
  const t = useConnectorT()
  const section = useSectionRead(["second-desk-now", pageKey], (reader) =>
    readNow(reader, pageKey, SECOND_DESK.name),
  )
  return (
    <section aria-label={SECOND_DESK.name}>
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={<KpiGridSkeleton cells={1} boxed />}
      >
        {(now) => (
          <KpiGrid
            boxed
            cells={[
              { label: t("kpi.open"), value: <CountFigure>{formatCount(now.open)}</CountFigure> },
            ]}
          />
        )}
      </SectionState>
    </section>
  )
}

/**
 * The page: the template's `connector` page as it stands, whose gate covers its own connector, and
 * the second desk's section beside it behind a gate of its own.
 */
function TwoDeskPage() {
  return (
    <>
      <ConnectorApp pageKey={KEY} />
      <div className="p-gutter">
        <PageGate connector={SECOND_DESK.name}>
          <SecondDeskSection pageKey={KEY} />
        </PageGate>
      </div>
    </>
  )
}

/** Mounts the page on the recording as `pnpm dev` does with `search` as its address's query. */
async function mountPage(search = ""): Promise<void> {
  if (recording === undefined) throw new Error("No recording of the two desks")
  const connectors = {
    page: { name: CONNECTOR_NAME, tools: SECOND_DESK.tools },
    second: { name: SECOND_DESK.name, tools: SECOND_DESK.tools },
  }
  const played = playRecording(recording, replayOptionsOf(new URLSearchParams(search), connectors))
  const container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    unmount = mountClaudeArtifact(TwoDeskPage, {
      connector: CONNECTOR_NAME,
      container,
      client: createTestQueryClient(),
      locale: "en-US",
      ...played,
    })
  })
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull(), {
    timeout: 10_000,
  })
}

/** The page's own key figures and the second desk's, each region as it reads. */
const ownFigures = () => screen.getByRole("region", { name: en("kpi.title") })
const secondDesk = () => screen.queryByRole("region", { name: SECOND_DESK.name })

describe.runIf(TWO_DESKS)("a page over two connectors on its recording", () => {
  beforeAll(async () => {
    const desks = await startDesks()
    try {
      const dir = twoDeskCopy()
      const { code, printed } = await record(dir, [], desksEnv(desks))
      if (code !== 0) throw new Error(printed)
      recording = writtenIn(dir)
    } finally {
      await desks.close()
    }
  })

  it("shows each connector's numbers, the same tool answered by each, and no failure", async () => {
    await mountPage()
    expect(within(ownFigures()).getByText(formatCount(37))).toBeDefined()
    const second = secondDesk()
    expect(second).not.toBeNull()
    expect(within(second as HTMLElement).getByText(formatCount(12))).toBeDefined()
    expect(screen.getByRole("table", { name: en("perDay.chart") })).toBeDefined()
    expect(screen.queryAllByRole("alert")).toEqual([])
  })

  it("closes the second connector's gate alone where it refuses, naming it (?fail=second/needs_reauth)", async () => {
    await mountPage("?fail=second/needs_reauth")
    const words = describePageFailure(
      new PageCallError("needs_reauth", "raw", { connector: SECOND_DESK.name }),
      "en-US",
      { pageHints: ARTIFACT_PAGE_HINTS },
    )
    expect(words.title).toContain(SECOND_DESK.name)
    const alerts = screen.getAllByRole("alert")
    expect(alerts.map((alert) => alert.textContent)).toEqual([expect.stringContaining(words.title)])
    expect(secondDesk()).toBeNull()
    expect(within(ownFigures()).getByText(formatCount(37))).toBeDefined()
    expect(screen.getByRole("table", { name: en("perDay.chart") })).toBeDefined()
  })

  it("closes the page's own gate alone where its own connector refuses (?fail=needs_reauth)", async () => {
    await mountPage("?fail=needs_reauth")
    const words = describePageFailure(
      new PageCallError("needs_reauth", "raw", { connector: CONNECTOR_NAME }),
      "en-US",
      { pageHints: ARTIFACT_PAGE_HINTS },
    )
    const alerts = screen.getAllByRole("alert")
    expect(alerts.map((alert) => alert.textContent)).toEqual([expect.stringContaining(words.title)])
    expect(screen.queryByRole("region", { name: en("kpi.title") })).toBeNull()
    const second = secondDesk()
    expect(second).not.toBeNull()
    expect(within(second as HTMLElement).getByText(formatCount(12))).toBeDefined()
  })

  it("fails the second connector's section alone where its tool fails, naming it (?fail=second/<tool>)", async () => {
    await mountPage(`?fail=second/${SECOND_DESK.tools[0] ?? ""}`)
    const second = secondDesk()
    expect(second).not.toBeNull()
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toEqual([within(second as HTMLElement).getByRole("alert")])
    expect(alerts[0]?.textContent).toContain(SECOND_DESK.name)
    expect(within(ownFigures()).getByText(formatCount(37))).toBeDefined()
  })

  it("fails the page's own sections alone where its own connector's tool fails (?fail=<tool>)", async () => {
    await mountPage(`?fail=${SECOND_DESK.tools[0] ?? ""}`)
    const second = secondDesk()
    expect(second).not.toBeNull()
    expect(within(second as HTMLElement).getByText(formatCount(12))).toBeDefined()
    expect(within(second as HTMLElement).queryByRole("alert")).toBeNull()
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0)
    expect(screen.queryByRole("table", { name: en("perDay.chart") })).toBeNull()
  })
})

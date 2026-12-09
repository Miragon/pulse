import { render } from "@testing-library/react"
import { vi } from "vitest"
import type {
  CauseGroupData,
  CauseIncidentData,
  CauseListData,
  CauseProcessData,
} from "@miragon/pulse-screens"
import { createTestQueryClient, TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { IncidentsFilter } from "../src/router/incidents-address.js"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import { IncidentsScreen, type IncidentsMoves } from "../src/screens/incidents/incidents-screen.js"

/**
 * The incident screen's fixtures (#671 S7a): the cause lists of a few engines as the feed
 * `engine_screen_causes_data` answers them, and the screen rendered over fakes of its reads.
 */

/** The clock the fixtures' times are raised before. */
export const NOW = "2026-12-08T10:42:05.000Z"

/** An instant `seconds` before `NOW`. */
const ago = (seconds: number) => new Date(Date.parse(NOW) - seconds * 1000).toISOString()

/** A process head: one incident read whole, none in the last hour, no more causes. */
export function head(
  bpmnProcessId: string,
  over: Partial<CauseProcessData> = {},
): CauseProcessData {
  return { bpmnProcessId, incidents: 1, read: 1, lastHour: 0, moreCauses: 0, ...over }
}

/** A cause: a failed job at `elementId`, its newest raised a minute ago in version 3. */
export function cause(
  bpmnProcessId: string,
  elementId: string,
  over: Partial<CauseGroupData> = {},
): CauseGroupData {
  const type = over.type ?? "failedJob"
  const signature = over.signature ?? `${elementId} failed`
  return {
    bpmnProcessId,
    elementId,
    type,
    signature,
    key: JSON.stringify([elementId, type, signature]),
    message: `${elementId} failed`,
    count: 1,
    lastHour: 0,
    newest: {
      incidentId: `${elementId}-incident`,
      instanceId: `${elementId}-instance`,
      definitionId: `${bpmnProcessId}:3`,
      version: 3,
      createdAt: ago(60),
    },
    ...over,
  }
}

/** A read that stopped at 2,000, the older incidents raised before ten minutes ago. */
export const STOPPED = { limit: 2000, incidents: 2000, complete: false, olderBefore: ago(600) }

/** One engine's first page: its heads and causes, its read complete unless `over` says otherwise. */
export function list(
  engine: string,
  processes: readonly CauseProcessData[],
  groups: readonly CauseGroupData[],
  over: Partial<CauseListData> = {},
): CauseListData {
  const sum = (counts: readonly number[]) => counts.reduce((total, count) => total + count, 0)
  return {
    engine,
    asOf: NOW,
    filter: {},
    read: {
      limit: 2000,
      incidents: sum(groups.map(({ count }) => count)),
      complete: true,
      olderBefore: null,
    },
    totals: {
      processes: processes.length,
      incidents: sum(processes.map(({ incidents }) => incidents)),
      lastHour: sum(processes.map(({ lastHour }) => lastHour)),
    },
    processes,
    groups,
    types: [...new Set(groups.map(({ type }) => type))],
    ...over,
  }
}

/**
 * prod-1, a Camunda 7 engine whose read stopped: Order (a part of it read, two causes, one in the
 * last hour), its incidents outside any process not read.
 */
export const PROD_1 = list(
  "prod-1",
  [head("order", { name: "Order", incidents: 1212, read: 728, lastHour: 24 })],
  [
    cause("order", "charge", {
      count: 640,
      countAtLeast: true,
      lastHour: 24,
      lastHourAtLeast: true,
    }),
    cause("order", "reserve", { count: 88, countAtLeast: true }),
  ],
  { read: STOPPED, unread: ["outsideAnyProcess"] },
)

/** c8-prod, a cluster read whole: Payment's cards declined. */
export const C8_PROD = list(
  "c8-prod",
  [head("payment", { name: "Payment", incidents: 3, read: 3 })],
  [cause("payment", "card", { type: "JOB_NO_RETRIES", count: 3, message: "card declined" })],
)

/** An engine with no open incident. */
export const quiet = (engine: string) => list(engine, [], [])

/** An incident of a cause's rows, raised `seconds` ago. */
export function incident(id: string, seconds: number): CauseIncidentData {
  return {
    id,
    type: "failedJob",
    message: "charge failed",
    createdAt: ago(seconds),
    instanceId: `pi-${id}`,
    elementId: "charge",
    definition: { id: "order:3", bpmnProcessId: "order", name: "Order", version: 3 },
  }
}

/** A failure a retry may change, as the feed's result says it. */
export const unreachable = (engine: string) => ({
  isError: true,
  content: [{ type: "text", text: `[unreachable] connection to engine ${engine} failed` }],
})

/** The engine list as `engine_list_engines` answers it. */
const engineList = (engines: readonly string[], refused: readonly string[] = []) => ({
  engines: engines.map((id) => ({
    id,
    environment: "default",
    dialect: id.startsWith("c8") ? "c8" : "c7",
  })),
  refused: refused.map((id) => ({ id, reason: "Its secret is not set." })),
})

/** The screen's moves, recorded. */
const recordedMoves = () => ({
  refine: vi.fn<IncidentsMoves["refine"]>(),
  pick: vi.fn<IncidentsMoves["pick"]>(),
  scope: vi.fn<IncidentsMoves["scope"]>(),
  open: vi.fn<IncidentsMoves["open"]>(),
})

/**
 * What the screen is rendered over: its engines, their answers by engine, its filter, the engine
 * it is narrowed to (none: every engine).
 */
export interface Over {
  readonly engines: readonly string[]
  readonly refused?: readonly string[]
  /** Each engine's answer of the cause list's feed, or a function of its arguments. */
  readonly causes: (args: Record<string, string>) => unknown
  readonly filter?: IncidentsFilter
  readonly engine?: string
  readonly locale?: string
  readonly tools?: Readonly<Record<string, unknown>>
}

/** The incident screen over `over`'s fakes, with its moves and every call it made. */
export function renderIncidents(over: Over) {
  const moves = recordedMoves()
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const navigate = vi.fn<(url: string) => void>()
  const client = createTestQueryClient()
  const view = render(
    <TestViewHost
      tools={{
        engine_list_engines: engineList(over.engines, over.refused),
        [CAUSES_FEED]: over.causes,
        engine_screen_verdict_data: { status: "warning", outsideAnyProcess: { count: 4 } },
        engine_bpmn_xml_data: { bpmnXml: null },
        ...over.tools,
      }}
      onHostAction={(action) => {
        if (action.type === "callTool") calls.push({ name: action.name, args: action.args })
      }}
      client={client}
      locale={over.locale ?? "en"}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <IncidentsScreen
        {...(over.engine === undefined ? {} : { engine: over.engine })}
        filter={over.filter ?? {}}
        navigate={navigate}
        moves={moves}
      />
    </TestViewHost>,
  )
  return { ...view, moves, calls, navigate, client }
}

/** The calls of `tool` the screen made, by the engine each named. */
export const enginesCalled = (
  calls: readonly { name: string; args: Record<string, unknown> }[],
  tool: string,
) => calls.filter(({ name }) => name === tool).map(({ args }) => args.engine)

/** The body's rows as they show: a head's or a foot's text, a row's cells. */
export function bodyRows(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLTableRowElement>("tbody > tr")].map((row) =>
    row.dataset.slot === undefined
      ? [...row.cells].map((cell) => cell.textContent).join(" | ")
      : `${row.dataset.slot.replace(/^data-table-(?:group-)?/, "")}: ${row.textContent}`,
  )
}

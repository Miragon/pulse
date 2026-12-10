// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import {
  CauseLists,
  type CauseCountData,
  type CauseIncidentData,
  type CauseListData,
} from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { CauseIncidents } from "./cause-incidents.js"
import {
  atElementOf,
  cause,
  head,
  inboxSlots,
  list,
  merged,
  seen,
  UNKNOWN_CLUSTER,
} from "./causes.test-support.js"
import type { CauseIncidentRow } from "./inbox-slots.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const AT_CHARGE = { elementId: "charge", type: "failedJob", signature: "charge failed" }

/** An engine's first page at the cause: Order, its newest incident's message `message`. */
const atCharge = (engine: string, over: { message?: string; rootCause?: string } = {}) =>
  list(
    engine,
    [head("order", { name: "Order", incidents: 3, read: 3 })],
    [cause("order", "charge", { count: 3, ...over })],
    { filter: AT_CHARGE },
  )

/** The newest incident of `atCharge`'s cause as its row, with its message whole. */
const newestRow = (engine: string, message: string): CauseIncidentRow => {
  const { newest } = cause("order", "charge")
  const incident: CauseIncidentData = {
    id: newest.incidentId,
    instanceId: newest.instanceId,
    definition: { id: newest.definitionId, bpmnProcessId: "order", version: 3 },
    elementId: "charge",
    type: "failedJob",
    message,
    createdAt: newest.createdAt,
  }
  return { engine, incident }
}

function shown(
  causes: ReturnType<typeof merged>,
  counts: Readonly<Record<string, CauseCountData | null>>,
  {
    rows = [],
    locale = "en",
    reading,
  }: { rows?: readonly CauseIncidentRow[]; locale?: string; reading?: readonly string[] } = {},
) {
  return render(
    <LocaleProvider locale={locale}>
      <CauseIncidents
        causes={causes}
        atElement={atElementOf(counts)}
        rows={rows}
        reading={reading}
        slots={inboxSlots().slots}
      />
    </LocaleProvider>,
  ).container
}

const part = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll(`[data-part=${name}]`)].map((element) => seen(element))

describe("CauseIncidents: the engines its counts stand on", () => {
  it("counts on the engines read, and says on how many where one failed, never its 0", () => {
    const container = shown(merged([atCharge("prod-1")], ["prod-2"]), {
      "prod-1": { count: 2431 },
    })

    expect(part(container, "cause-counts")).toEqual([
      "2,431 at this element of this type, all versions · 3 with this message · 0 in the last hour",
    ])
    expect(part(container, "cause-engines-read")).toEqual(["Counted on 1 of 2 engines."])
  })

  it("shows the count at the element unknown where an engine read gives none, even left out", () => {
    const both = merged([atCharge("prod-1"), atCharge("prod-2")])
    const container = shown(both, { "prod-1": { count: 2431 } })

    expect(part(container, "cause-at-element")).toEqual(["—"])
    expect(container.querySelector("[data-part=cause-engines-read]")).toBeNull()
  })

  it("shows no head and no table where no engine was read, only a cluster that lists no process", () => {
    const failed = shown(merged([], ["prod-1"]), {})
    expect(failed.textContent).toBe("")
    expect(failed.querySelector("table")).toBeNull()
    cleanup()
    const cluster = { ...UNKNOWN_CLUSTER, filter: AT_CHARGE } satisfies CauseListData
    const unknown = shown(merged([cluster]), {})
    expect(part(unknown, "causes-unknown")).toEqual([
      "Pulse sees no process on c8-dark, so the engine's incidents are unknown.",
    ])
    expect(unknown.querySelector("[data-part=cause-counts]")).toBeNull()
  })

  it("names a cluster that lists no process beside the engines read", () => {
    const container = shown(merged([atCharge("prod-1"), UNKNOWN_CLUSTER]), {
      "prod-1": { count: 3 },
    })

    expect(part(container, "cause-engines-read")).toEqual(["Counted on 1 of 2 engines."])
    expect(part(container, "causes-unknown")).toEqual([
      "Pulse sees no process on c8-dark, so the engine's incidents are unknown.",
    ])
  })

  it("names an engine still reading and counts it among the engines in view, never as complete", () => {
    const container = shown(
      merged([atCharge("prod-1")]),
      { "prod-1": { count: 2431 } },
      {
        reading: ["prod-2"],
      },
    )

    expect(part(container, "cause-engines-read")).toEqual(["Counted on 1 of 2 engines."])
    expect(part(container, "causes-reading")).toEqual(["Still reading prod-2."])
    cleanup()
    const none = shown(merged([], ["prod-1"]), {}, { reading: ["prod-2"] })
    expect(part(none, "causes-reading")).toEqual(["Still reading prod-2."])
    expect(none.querySelector("table")).toBeNull()
  })

  it("says on how many engines it counted in German", () => {
    setFormatLocale({ language: "de", locale: "de-DE", timeZone: "UTC" })
    const container = shown(
      merged([atCharge("prod-1")], ["prod-2", "prod-3"]),
      { "prod-1": { count: 3 } },
      { locale: "de" },
    )

    expect(part(container, "cause-engines-read")).toEqual(["Gezählt auf 1 von 3 Engines."])
  })
})

describe("CauseIncidents: the newest message", () => {
  const whole = `${"x".repeat(400)} END`
  const cut = whole.slice(0, CauseLists.MESSAGE_LENGTH)

  it("shows it whole from its row where the list cut it", () => {
    const container = shown(
      merged([atCharge("prod-1", { message: cut })]),
      { "prod-1": { count: 3 } },
      { rows: [newestRow("prod-1", whole)] },
    )

    expect(part(container, "cause-newest-message")).toEqual([whole])
  })

  it("marks the list's text as cut where no row holds that incident", () => {
    const other = { ...newestRow("prod-2", whole) }
    const container = shown(
      merged([atCharge("prod-1", { message: cut })]),
      { "prod-1": { count: 3 } },
      { rows: [other] },
    )

    expect(part(container, "cause-newest-message")).toEqual([`${cut}…`])
  })

  it("adds its root cause only where the message does not start with it", () => {
    const first = shown(
      merged([atCharge("prod-1", { message: cut, rootCause: `${cut.slice(0, 299)}…` })]),
      {
        "prod-1": { count: 3 },
      },
    )
    expect(first.querySelector("[data-part=cause-root-cause]")).toBeNull()
    cleanup()
    const java =
      "org.acme.PaymentException: card declined\nCaused by: java.net.ConnectException: refused"
    const caused = shown(
      merged([atCharge("prod-1", { message: java, rootCause: "ConnectException: refused" })]),
      { "prod-1": { count: 3 } },
    )
    expect(part(caused, "cause-root-cause")).toEqual(["Root cause: ConnectException: refused"])
  })
})

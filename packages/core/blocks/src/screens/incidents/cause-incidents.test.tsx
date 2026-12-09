// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { formatInstant, LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { CauseIncidentData, CauseListData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CauseIncidents, type CauseIncidentsProps } from "./cause-incidents.js"
import {
  ago,
  atElementOf,
  cause,
  head,
  inboxSlots,
  list,
  merged,
  seen,
  STOPPED,
} from "./causes.test-support.js"
import type { CauseIncidentRow } from "./inbox-slots.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const GE = "≥ "
const SIGNATURE = "Unknown property used in expression: <v>"
const AT_CHARGE = { elementId: "charge", type: "failedJob", signature: SIGNATURE }
const MESSAGE = "Unknown property used in expression: ${paymentService.charge(orderId)}"

/** prod-1 at the cause: Order, its read stopped, its newest incident's root cause apart. */
const PROD_1 = list(
  "prod-1",
  [
    head("order", {
      name: "Order",
      incidents: 1996,
      incidentsAtLeast: true,
      read: 1996,
      lastHour: 40,
    }),
  ],
  [
    cause("order", "charge", {
      signature: SIGNATURE,
      message: MESSAGE,
      rootCause: "Cannot resolve identifier 'paymentService'",
      count: 1996,
      countAtLeast: true,
      lastHour: 40,
    }),
  ],
  { filter: AT_CHARGE, read: STOPPED },
)

/** prod-2 at the cause: refund in tenant south, its newest incident newer than prod-1's. */
const PROD_2 = list(
  "prod-2",
  [head("refund", { tenantId: "south", incidents: 3, read: 3 })],
  [
    cause("refund", "charge", {
      tenantId: "south",
      signature: SIGNATURE,
      message: "Unknown property used in expression: ${refunds}",
      count: 3,
      newest: { ...cause("refund", "charge").newest, createdAt: ago(3) },
    }),
  ],
  { filter: AT_CHARGE },
)

const incident = (id: string, over: Partial<CauseIncidentData> = {}): CauseIncidentData => ({
  id,
  instanceId: `${id}-instance`,
  definition: { id: "order:31", bpmnProcessId: "order", name: "Order", version: 31 },
  elementId: "charge",
  type: "failedJob",
  message: MESSAGE,
  createdAt: ago(7),
  ...over,
})

const GONE = { id: "refund:2", bpmnProcessId: "refund" }
const ROWS: CauseIncidentRow[] = [
  { engine: "prod-2", incident: incident("i-2", { definition: GONE, createdAt: ago(3) }) },
  { engine: "prod-1", incident: incident("i-1") },
]

function shown(
  lists: readonly CauseListData[],
  over: Partial<CauseIncidentsProps> & { locale?: string; page?: boolean } = {},
) {
  const { locale = "en", page = false, ...props } = over
  const { slots, asked } = inboxSlots(page)
  const { container } = render(
    <LocaleProvider locale={locale}>
      <CauseIncidents
        causes={merged(lists)}
        atElement={atElementOf({ "prod-1": { count: 2431 } })}
        rows={ROWS.filter((row) => lists.some((part) => part.engine === row.engine))}
        elementName="Charge payment"
        slots={slots}
        {...props}
      />
    </LocaleProvider>,
  )
  return { container, asked }
}

const part = (container: HTMLElement, name: string) =>
  seen(container.querySelector(`[data-part=${name}]`)!)

const cells = (container: HTMLElement) =>
  [...container.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("td")].map(seen),
  )

describe("CauseIncidents: the head", () => {
  it("says the cause's type at its element in its process, its newest message whole with its root cause, and its counts", () => {
    const { container } = shown([PROD_1])

    expect(part(container, "cause-head")).toBe(
      [
        "Failed job at Charge payment, in Order (order)",
        MESSAGE,
        "Root cause: Cannot resolve identifier 'paymentService'",
        `2,431 at this element of this type, all versions · ${GE}1,996 with this message · 40 in the last hour`,
      ].join(""),
    )
    expect(container.querySelector("[data-part=cause-at-element] svg")).not.toBeNull()
  })

  it("takes the newest message of the processes it lies in, each in its tenant, and sums the engines' counts", () => {
    const { container } = shown([PROD_1, PROD_2], {
      atElement: atElementOf({ "prod-1": { count: 5000, atLeast: true }, "prod-2": { count: 3 } }),
    })

    expect(container.querySelector("[data-part=cause-head] p")?.textContent).toBe(
      "Failed job at Charge payment, in Order (order); refund, tenant south",
    )
    expect(part(container, "cause-newest-message")).toBe(
      "Unknown property used in expression: ${refunds}",
    )
    expect(container.querySelector("[data-part=cause-root-cause]")).toBeNull()
    expect(part(container, "cause-at-element")).toBe(`${GE}5,003`)
  })

  it("shows a count an engine could not give as unknown, never 0", () => {
    const { container } = shown([PROD_1, PROD_2], {
      atElement: atElementOf({ "prod-1": null, "prod-2": { count: 3 } }),
      elementName: undefined,
    })
    const unknown = container.querySelector("[data-part=cause-at-element]")

    expect(seen(unknown!)).toBe("—")
    expect(unknown?.getAttribute("title")).toBe("Unknown: the engine did not count them")
    expect(unknown?.textContent).toBe("—Unknown: the engine did not count them")
    expect(container.querySelector("[data-part=cause-head] p")?.textContent).toMatch(
      /^Failed job at charge, /,
    )
  })

  it("keeps its counts where no incident of the cause is open any more, and says none", () => {
    const gone = list("prod-1", [], [], { filter: AT_CHARGE })
    const { container } = shown([gone], {
      atElement: atElementOf({ "prod-1": { count: 0 } }),
      rows: [],
    })

    expect(part(container, "cause-head")).toBe(
      "0 at this element of this type, all versions · 0 with this message · 0 in the last hour",
    )
    expect(container.querySelector("[data-part=cause-at-element] svg")).toBeNull()
    expect(container.textContent).toContain("No open incidents with this cause.")
  })
})

describe("CauseIncidents: the rows", () => {
  it("lists the incidents newest first, their instance, version, time and message, and how many of the cause show", () => {
    const { container } = shown([PROD_1])

    expect([...container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual([
      "Instance",
      "Version",
      "Raised",
      "Message",
    ])
    expect(cells(container).map((row) => [row[0], row[1], row[3]])).toEqual([
      ["i-1-instance", "v31", MESSAGE],
    ])
    expect(part(container, "cause-more")).toBe(`1 of ${GE}1,996`)
  })

  it("adds the engine and the process across them, and says a version the engine no longer holds is unknown", () => {
    const { container } = shown([PROD_1, PROD_2])
    const version = container.querySelector("[data-part=version]")

    expect([...container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual([
      "Engine",
      "Process",
      "Instance",
      "Version",
      "Raised",
      "Message",
    ])
    expect(cells(container).map((row) => row.slice(0, 4))).toEqual([
      ["prod-2", "refund", "i-2-instance", "unknown"],
      ["prod-1", "Order", "i-1-instance", "v31"],
    ])
    expect(version?.getAttribute("title")).toBe("The engine no longer holds this version")
  })

  it("opens an incident at its instance and copies its id, named by its instance, engine and time", () => {
    const { container, asked } = shown([PROD_1, PROD_2])
    const [newest] = [...container.querySelectorAll<HTMLElement>("tbody tr")]

    expect(newest?.getAttribute("aria-label")).toBe(
      `Incident in instance i-2-instance on prod-2, raised ${formatInstant(ago(3))}`,
    )
    fireEvent.click(newest!)
    fireEvent.keyDown(newest!, { key: "c", ctrlKey: true })
    expect(asked.opened).toEqual([
      {
        target: {
          kind: "instance",
          engine: "prod-2",
          instanceId: "i-2-instance",
          incidentId: "i-2",
        },
        how: { toSide: false },
      },
    ])
    expect(asked.copied).toEqual([{ text: "i-2", label: "incident ID" }])
  })

  it("links each row to its incident at its instance on a page with addresses", () => {
    const { container } = shown([PROD_1], { page: true })

    expect(container.querySelector("tbody tr")?.getAttribute("aria-label")).toBe(
      `Incident in instance i-1-instance, raised ${formatInstant(ago(7))}`,
    )
    expect(container.querySelector("tbody tr")?.getAttribute("data-href")).toBe(
      "/instances/i-1-instance/i-1",
    )
  })

  it("asks for the next page with Load more, waits while it reads, and offers the surface's retry beside it", () => {
    const onMore = vi.fn()
    shown([PROD_1], {
      more: {
        busy: false,
        onMore,
        beside: (retry) => (
          <button type="button" onClick={retry}>
            Again
          </button>
        ),
      },
    })

    fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    fireEvent.click(screen.getByRole("button", { name: "Again" }))
    expect(onMore).toHaveBeenCalledTimes(2)
    cleanup()
    shown([PROD_1], { more: { busy: true, onMore } })
    expect(screen.getByRole("button", { name: "Load more" }).getAttribute("aria-disabled")).toBe(
      "true",
    )
    cleanup()
    shown([PROD_1])
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })
})

describe("CauseIncidents in German", () => {
  it("words the head, the counts and the columns in German", () => {
    setFormatLocale({ language: "de", locale: "de-DE", timeZone: "UTC" })
    const { container } = shown([PROD_1, PROD_2], {
      locale: "de",
      atElement: atElementOf({ "prod-1": null, "prod-2": { count: 3 } }),
    })

    expect(container.querySelector("[data-part=cause-head] p")?.textContent).toBe(
      "Fehlgeschlagener Job an Charge payment, in Order (order); refund, Mandant south",
    )
    expect(part(container, "cause-counts")).toBe(
      `— an diesem Element mit diesem Typ, alle Versionen · ${GE}1.999 mit dieser Meldung · 40 in der letzten Stunde`,
    )
    expect([...container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual([
      "Engine",
      "Prozess",
      "Instanz",
      "Version",
      "Aufgetreten",
      "Meldung",
    ])
    expect(cells(container)[0]?.[3]).toBe("unbekannt")
    expect(part(container, "cause-more")).toBe(`2 von ${GE}1.999`)
  })
})

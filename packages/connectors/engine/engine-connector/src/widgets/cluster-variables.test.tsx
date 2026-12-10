// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import {
  type QueryClient,
  TestViewHost,
  createTestQueryClient,
} from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_INSTANCE_DETAIL_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { InstanceDetailData } from "../view-models.js"
import { CLUSTER_INSTANCE } from "./cluster-instance.test-support.js"
import { type Gate, gateWhere } from "./cluster-retry.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { NavProvider } from "./navigation.js"

/**
 * A cluster instance's variable edit in the cockpit (#842 S9), under the gate feed's real answer:
 * shown where the cluster takes writes, asking first with the variable, its new value, the
 * instance and the engine named, then `engine_change_variable` with the value's JSON text, every
 * digit as typed; its outcome said once by its toast, focus kept in the list (write-focus.ts),
 * the saved value held while the cluster's lists lag. Hidden on a read-only cluster, on a host that writes
 * nothing and on a value the cluster cut.
 */

afterEach(cleanup)

const RENDER = { timeout: 15_000 }
const ID = CLUSTER_INSTANCE.instance.id

/** DSP-3001 waiting on nothing, so its variables' tab opens first. */
const INSTANCE: InstanceDetailData = {
  ...CLUSTER_INSTANCE,
  incidents: [],
  incidentCount: 0,
  incidentCountAtLeast: undefined,
  openTasks: [],
  openTaskCount: 0,
  openTaskCountAtLeast: undefined,
  variables: {
    orderId: { value: "ORD-1001" },
    amount: { value: 42 },
    // As the server hands a number past 2^53 (cluster-instance.ts): its digits beside the value.
    ledger: { value: 9007199254740992, json: "9007199254740993" },
    payload: { value: '{"lines":[{"sku":"A-1"', truncated: true },
  },
}

interface Place {
  gate: Gate
  tools?: Record<string, unknown>
  client?: QueryClient
  writes?: boolean
  locale?: string
}

function renderOn({ gate, tools = {}, client, writes, locale = "en" }: Place) {
  render(
    <LocaleProvider locale={locale}>
      <NavProvider value={vi.fn()}>
        <TestViewHost
          tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, ...tools }}
          client={client ?? createTestQueryClient()}
          locale={locale}
          {...(writes === undefined ? {} : { writes })}
        >
          <InstanceDetailWidget data={INSTANCE} processInstanceId={ID} engine="c8" dialect="c8" />
        </TestViewHost>
      </NavProvider>
    </LocaleProvider>,
  )
}

/** Opens the edit of `name`, enters `entry` and saves: the dialog, if the save asks first. */
async function saved(name: string, entry: string, save = /^Save /) {
  fireEvent.click(
    await screen.findByRole("button", { name: new RegExp(`^Edit ${name}$|^${name} bearbeiten$`) }),
  )
  const input = screen.getByRole("textbox", { name: new RegExp(name) })
  const before = (input as HTMLInputElement).value
  fireEvent.change(input, { target: { value: entry } })
  fireEvent.click(screen.getByRole("button", { name: save }))
  return { input, before }
}

const LIVE = '[aria-live]:not([aria-live="off"]), [role="alert"], [role="status"]'

/** The live regions a screen reader hears `words` from: the outermost ones that hold them. */
function saying(words: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(LIVE)).filter(
    (region) =>
      (region.textContent ?? "").includes(words) &&
      !region.parentElement?.closest(LIVE)?.textContent?.includes(words),
  )
}

/** A promise the test settles: the instance's refetch held in flight. */
function held<T>() {
  let release: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const valueCell = (name: string) =>
  within(screen.getByRole("row", { name: new RegExp(`^${name} `) })).getAllByRole("cell")[2]

const SAVED = "Variable orderId saved. The cluster's lists show it a few seconds later."

describe("a cluster instance's variable edit in the cockpit", RENDER, () => {
  it("asks first, naming the variable, its new value, the instance and the engine, then writes its text as JSON, says it once and keeps focus in the list", async () => {
    const written: unknown[] = []
    renderOn({
      gate: await gateWhere(true),
      tools: {
        engine_change_variable: (args: unknown) => {
          written.push(args)
          return { success: true }
        },
        [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
      },
    })
    const { before } = await saved("orderId", "ORD-2002")

    const dialog = await screen.findByRole("alertdialog")
    expect(before).toBe("ORD-1001")
    expect(written).toEqual([])
    for (const words of [
      "Change variable orderId?",
      "The cluster keeps no type, so it takes the value as you wrote it.",
      'New value"ORD-2002"',
      "Business keyDSP-3001",
      "Enginec8",
    ]) {
      expect(dialog.textContent).toContain(words)
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Change variable" }))

    await waitFor(() => expect(saying(SAVED)).toHaveLength(1))
    expect(saying(SAVED)[0].dataset.slot).toBe("toast-viewport")
    expect(written).toEqual([
      { processInstanceId: ID, variableName: "orderId", valueJson: '"ORD-2002"', engine: "c8" },
    ])
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(valueCell("orderId")?.textContent).toBe("ORD-2002")
    // The row opens nothing and its editor gave way: its table's own tab stop takes focus.
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Process instance variables"),
    )
    expect(document.activeElement?.closest('[role="tabpanel"]')).not.toBeNull()
    expect(saying("Variable orderId saved")).toHaveLength(1)
  })

  it("starts from every digit of a number past 2^53, sends the digits as typed, and refuses an entry that is no JSON at its control", async () => {
    const written: Array<Record<string, unknown>> = []
    renderOn({
      gate: await gateWhere(true),
      tools: {
        engine_change_variable: (args: Record<string, unknown>) => {
          written.push(args)
          return { success: true }
        },
        [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
      },
    })
    expect((await screen.findByRole("row", { name: /^ledger / })).textContent).toContain(
      "9007199254740993",
    )

    const { input } = await saved("amount", "many")
    expect(input.getAttribute("aria-invalid")).toBe("true")
    expect(screen.getByRole("alert").textContent).toBe(
      "Invalid value: expected JSON. Fix the input and save again.",
    )
    expect(screen.queryByRole("alertdialog")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Cancel editing amount" }))

    const { before } = await saved("ledger", "9007199254740995")
    expect(before).toBe("9007199254740993")
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change variable",
      }),
    )
    await waitFor(() => expect(written).toHaveLength(1))
    expect(written[0]?.valueJson).toBe("9007199254740995")
    await waitFor(() => expect(valueCell("ledger")?.textContent).toBe("9007199254740995"))
  })

  it("holds the saved value while the cluster's lists lag, then shows what a fresh read holds", async () => {
    const reads = [held<InstanceDetailData>(), held<InstanceDetailData>()]
    let read = 0
    const client = createTestQueryClient()
    renderOn({
      gate: await gateWhere(true),
      client,
      tools: {
        engine_change_variable: () => ({ success: true }),
        [ENGINE_INSTANCE_DETAIL_DATA]: () => reads[read++]?.promise ?? new Promise(() => undefined),
      },
    })
    await saved("orderId", "ORD-2002")
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change variable",
      }),
    )
    await waitFor(() => expect(valueCell("orderId")?.textContent).toBe("ORD-2002"))

    // The export lags: a fresh read still holds the value it was saved over.
    const lagging = { ...INSTANCE, fetchedAt: "2026-11-30T12:00:05.000Z" }
    reads[0].release(lagging)
    await waitFor(() => expect(read).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(valueCell("orderId")?.textContent).toBe("ORD-2002")

    // The process set another value since: the fresh read shows it, never the saved one.
    void client.invalidateQueries({ queryKey: ["engine:instance-detail"] })
    const variables = { ...INSTANCE.variables, orderId: { value: "ORD-3003" } }
    reads[1].release({ ...INSTANCE, variables, fetchedAt: "2026-11-30T12:00:10.000Z" })
    await waitFor(() => expect(valueCell("orderId")?.textContent).toBe("ORD-3003"))
  })

  it("ends the hold once a fresh read showed another value, so a value the process set back shows", async () => {
    const reads = [held<InstanceDetailData>(), held<InstanceDetailData>()]
    let read = 0
    const client = createTestQueryClient()
    renderOn({
      gate: await gateWhere(true),
      client,
      tools: {
        engine_change_variable: () => ({ success: true }),
        [ENGINE_INSTANCE_DETAIL_DATA]: () => reads[read++]?.promise ?? new Promise(() => undefined),
      },
    })
    await saved("orderId", "ORD-2002")
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change variable",
      }),
    )
    await waitFor(() => expect(read).toBe(1))

    // The export caught up: the fresh read holds the saved value.
    const exported = { ...INSTANCE.variables, orderId: { value: "ORD-2002" } }
    reads[0].release({ ...INSTANCE, variables: exported, fetchedAt: "2026-11-30T12:00:05.000Z" })
    await waitFor(() => expect(client.isFetching()).toBe(0))

    // The process set the old value back since: the next read shows it, the hold is over.
    void client.invalidateQueries({ queryKey: ["engine:instance-detail"] })
    const setBack = { ...INSTANCE.variables, orderId: { value: "ORD-1001" } }
    reads[1].release({ ...INSTANCE, variables: setBack, fetchedAt: "2026-11-30T12:00:10.000Z" })
    await waitFor(() => expect(read).toBe(2))
    await waitFor(() => expect(valueCell("orderId")?.textContent).toBe("ORD-1001"))
  })

  it("holds a saved value on its own instance alone, never on another that holds the same name", async () => {
    const other: InstanceDetailData = {
      ...INSTANCE,
      instance: { ...INSTANCE.instance, id: "2251799813685999", businessKey: "DSP-3002" },
    }
    const client = createTestQueryClient()
    const gate = await gateWhere(true)
    const on = (data: InstanceDetailData) => (
      <LocaleProvider locale="en">
        <NavProvider value={vi.fn()}>
          <TestViewHost
            tools={{
              [ENGINE_WIDGET_ACTIONS_DATA]: gate,
              engine_change_variable: () => ({ success: true }),
              [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
            }}
            client={client}
            locale="en"
          >
            <InstanceDetailWidget
              data={data}
              processInstanceId={data.instance.id}
              engine="c8"
              dialect="c8"
            />
          </TestViewHost>
        </NavProvider>
      </LocaleProvider>
    )
    const { rerender } = render(on(INSTANCE))
    await saved("orderId", "ORD-2002")
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change variable",
      }),
    )
    await waitFor(() => expect(valueCell("orderId")?.textContent).toBe("ORD-2002"))

    // Open caller, or any other instance: the view stays mounted, the instance changes.
    rerender(on(other))
    await screen.findByText(/DSP-3002/)
    expect(valueCell("orderId")?.textContent).toBe("ORD-1001")
  })

  it("words a refusal in its dialog, the cluster's reason under Details", async () => {
    const refusal = `[rejected] Instance ${ID} is not running on this cluster, so Pulse changed nothing.`
    renderOn({
      gate: await gateWhere(true),
      tools: {
        engine_change_variable: () => ({
          isError: true,
          content: [{ type: "text", text: refusal }],
        }),
        [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
      },
    })
    await saved("amount", "43")
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Change variable" }))

    await waitFor(() => expect(dialog.textContent).toContain("The change was refused"))
    expect(dialog.textContent).not.toContain("Something went wrong")
  })

  it("asks in German, by brand-tone, where the host speaks it", async () => {
    renderOn({ gate: await gateWhere(true), locale: "de" })
    await saved("amount", "43", /speichern$/)

    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("Variable amount ändern?")
    expect(dialog.textContent).toContain("Der Cluster speichert keinen Typ")
    expect(within(dialog).getByRole("button", { name: "Variable ändern" })).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Wert behalten" })).toBeTruthy()
  })

  it("offers no edit on a read-only cluster, on a host that writes nothing, or of a value the cluster cut", async () => {
    const writable = await gateWhere(true)
    for (const place of [{ gate: await gateWhere(false) }, { gate: writable, writes: false }]) {
      renderOn(place)
      await screen.findByRole("row", { name: /^orderId / })
      expect(screen.queryByRole("button", { name: /^Edit / })).toBeNull()
      cleanup()
    }
    renderOn({ gate: writable })
    expect(await screen.findByRole("button", { name: "Edit orderId" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Edit payload" })).toBeNull()
  })
})

// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_LIST_ENGINES,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { InstanceDetailData } from "../view-models.js"
import { CLUSTER_INSTANCE } from "./cluster-instance.test-support.js"
import { type Gate, gateWhere } from "./cluster-retry.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { NavProvider } from "./navigation.js"

/**
 * A cluster instance's cancel in the cockpit (#842 S8), under the gate feed's real answer: shown on
 * a root instance where the cluster takes writes and the toolset holds admin, asking first with
 * the instance, its business key, its version, the engine and its environment and a reason the
 * person gives, a blank one said at its field; then `engine_cancel_process_instance`'s plan and the
 * call with its token (S7), the reason in both; its outcome said once by its toast, focus on the
 * view's heading as its control gives way (write-focus.ts), the cancelled state held while the
 * cluster's read still shows the instance running, for its own engine and instance alone. Hidden on
 * a read-only cluster, without admin, on a host that writes nothing and on a called instance.
 */

afterEach(cleanup)

const RENDER = { timeout: 15_000 }
const ID = CLUSTER_INSTANCE.instance.id
const TOKEN = "v1.plan.mac"
const CANCELLED = "Instance DSP-3001 cancelled. The cluster's lists show it a few seconds later."

interface Place {
  gate: Gate
  data?: InstanceDetailData
  tools?: Record<string, unknown>
  writes?: boolean
  locale?: string
  contexts?: string[]
}

function view(data: InstanceDetailData, engine: string) {
  return (
    <InstanceDetailWidget
      data={data}
      processInstanceId={data.instance.id}
      engine={engine}
      dialect="c8"
    />
  )
}

function renderOn({
  gate,
  data = CLUSTER_INSTANCE,
  tools = {},
  writes,
  locale = "en",
  contexts,
}: Place) {
  const host = (shown: InstanceDetailData, engine = "c8") => (
    <LocaleProvider locale={locale}>
      <NavProvider value={vi.fn()}>
        <TestViewHost
          tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, ...tools }}
          client={createTestQueryClient()}
          locale={locale}
          onModelContext={(text) => contexts?.push(text)}
          {...(writes === undefined ? {} : { writes })}
        >
          {view(shown, engine)}
        </TestViewHost>
      </NavProvider>
    </LocaleProvider>
  )
  const { rerender } = render(host(data))
  return {
    showing: (shown: InstanceDetailData, engine?: string) => rerender(host(shown, engine)),
  }
}

/** The server's cancel: its plan without a token, its write with one; each call recorded. */
function cancelTool(sent: Record<string, unknown>[], answer = () => ({ success: true })) {
  return (args: Record<string, unknown>) => {
    sent.push(args)
    if (args.planToken === undefined) {
      const plan = { tool: "engine_cancel_process_instance", engine: "c8", requests: [] }
      return { structuredContent: { status: "planned", plan, planToken: TOKEN } }
    }
    return { structuredContent: answer() }
  }
}

const LIVE = '[aria-live]:not([aria-live="off"]), [role="alert"], [role="status"]'

/** The live regions a screen reader hears `words` from: the outermost ones that hold them. */
const saying = (words: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(LIVE)).filter(
    (region) =>
      (region.textContent ?? "").includes(words) &&
      !region.parentElement?.closest(LIVE)?.textContent?.includes(words),
  )

const cancelButton = () => screen.findByRole("button", { name: /^Cancel instance$/ })

describe("a cluster instance's cancel in the cockpit", RENDER, () => {
  it("asks first with the instance, the engine and a reason, a blank one said at its field, then sends the plan's call and the call with its token", async () => {
    const sent: Record<string, unknown>[] = []
    const contexts: string[] = []
    renderOn({
      gate: await gateWhere(true),
      contexts,
      tools: {
        engine_cancel_process_instance: cancelTool(sent),
        [ENGINE_LIST_ENGINES]: { engines: [{ id: "c8", environment: "prod" }] },
        // The cluster's read still shows it running: its export lags behind the cancel.
        [ENGINE_INSTANCE_DETAIL_DATA]: CLUSTER_INSTANCE,
      },
    })
    const opener = await cancelButton()
    opener.focus()
    fireEvent.click(opener)
    const dialog = await screen.findByRole("alertdialog")
    for (const words of [
      "Cancel this process instance?",
      "The cluster ends the instance and the instances it called, and its open incidents close. You cannot undo this.",
      "Business keyDSP-3001",
      "Enginec8",
      "EnvironmentPROD",
      "Pulse writes it to its audit log. The cluster keeps no reason.",
    ]) {
      expect(dialog.textContent).toContain(words)
    }
    const reason = within(dialog).getByRole("textbox", { name: "Reason" })

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel instance" }))
    expect(within(dialog).getByText("Give a reason for the cancel.")).toBeTruthy()
    expect(reason.getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(reason)
    expect(sent).toEqual([])

    fireEvent.change(reason, { target: { value: " The order was withdrawn. " } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel instance" }))
    await waitFor(() => expect(saying(CANCELLED)).toHaveLength(1))
    const args = { processInstanceId: ID, engine: "c8", reason: "The order was withdrawn." }
    expect(sent).toEqual([args, { ...args, planToken: TOKEN }])
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(document.activeElement?.tagName).toBe("H1")
    // Held while the cluster's read still shows it running.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(screen.getByText("Cancelled")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Cancel instance$/ })).toBeNull()
    expect(contexts.at(-1)).toContain("or cancels a root instance, and changes nothing else")
    expect(contexts.at(-1)).toContain('state="cancelled"')
  })

  it("holds the cancelled state for its own engine and instance alone", async () => {
    const sent: Record<string, unknown>[] = []
    const { showing } = renderOn({
      gate: await gateWhere(true),
      tools: { engine_cancel_process_instance: cancelTool(sent) },
    })
    fireEvent.click(await cancelButton())
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Withdrawn." } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel instance" }))
    await screen.findByText("Cancelled")

    const other = {
      ...CLUSTER_INSTANCE,
      instance: { ...CLUSTER_INSTANCE.instance, id: "2251799813685399" },
    }
    showing(other)
    expect(await cancelButton()).toBeTruthy()
    expect(screen.queryByText("Cancelled")).toBeNull()

    // The same key on another cluster is another instance: its Cancel stays.
    showing(CLUSTER_INSTANCE, "c8-b")
    expect(await cancelButton()).toBeTruthy()
    expect(screen.queryByText("Cancelled")).toBeNull()
    showing(CLUSTER_INSTANCE)
    expect(await screen.findByText("Cancelled")).toBeTruthy()
  })

  it("shows the cluster's refusal in its dialog, said there once, with no toast", async () => {
    const refusal = "[rejected] Instance 2251799813685300 ended before the cancel reached it."
    renderOn({
      gate: await gateWhere(true),
      tools: {
        engine_cancel_process_instance: cancelTool([], () => {
          throw new Error(refusal)
        }),
      },
    })
    fireEvent.click(await cancelButton())
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Withdrawn." } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel instance" }))
    await waitFor(() => expect(dialog.textContent).toContain("ended before the cancel reached it"))
    expect(screen.queryByText(CANCELLED)).toBeNull()
    expect(screen.queryByText("Cancelled")).toBeNull()
  })

  it("is hidden on a read-only cluster, without admin, on a host that writes nothing and on a called instance", async () => {
    const called = { ...CLUSTER_INSTANCE, callerInstanceId: "2251799813685100" }
    for (const place of [
      { gate: await gateWhere(false) },
      { gate: await gateWhere(true, "operations") },
      { gate: await gateWhere(true), writes: false },
      { gate: await gateWhere(true), data: called },
    ]) {
      let asked = 0
      renderOn({ ...place, gate: (() => ((asked += 1), place.gate)) as unknown as Gate })
      fireEvent.mouseDown(screen.getByRole("tab", { name: /^Incidents/ }))
      await screen.findByRole("button", { name: /^Find cause in chat/ })
      if (place.writes !== false) await waitFor(() => expect(asked).toBeGreaterThan(0))
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
      expect(screen.queryByRole("button", { name: /^Cancel instance$/ })).toBeNull()
      cleanup()
    }
  })

  it("asks in German, the words of the glossary", async () => {
    renderOn({ gate: await gateWhere(true), locale: "de" })
    fireEvent.click(await screen.findByRole("button", { name: /^Instanz abbrechen$/ }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Diese Prozessinstanz abbrechen?")).toBeTruthy()
    expect(dialog.textContent).toContain(
      "Der Cluster beendet die Instanz und die Instanzen, die sie aufgerufen hat, und schließt ihre offenen Incidents. Das lässt sich nicht rückgängig machen.",
    )
    expect(within(dialog).getByRole("textbox", { name: "Grund" })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Instanz abbrechen" }))
    expect(within(dialog).getByText("Gib einen Grund für den Abbruch an.")).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Instanz behalten" })).toBeTruthy()
  })
})

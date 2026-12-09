// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import {
  type QueryClient,
  TestViewHost,
  createTestQueryClient,
} from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_INSTANCE_DETAIL_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { InstanceDetailData } from "../view-models.js"
import { CALLED_INCIDENT } from "./cluster-instance.test-support.js"
import {
  type Gate,
  RETRIED_INCIDENT,
  RETRYABLE_INSTANCE,
  gateWhere,
} from "./cluster-retry.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { NavProvider } from "./navigation.js"

/**
 * After the cockpit retries a cluster's incident (#842 S6): the write goes by the incident's key
 * to its engine, its outcome is said once, by its toast, which says the cluster's lists show it
 * late (as exported), focus stays in the list (lib/write-focus.ts), the done mark holds while the
 * cluster's lists still show the incident open and goes with its row, a new incident of the job
 * offering Retry again, and a refusal in the incident's state is worded in its dialog as one, never
 * "Something went wrong". On a cluster that takes the retry, the model hears so and the hand-off
 * plans a fix.
 */

afterEach(cleanup)

const RENDER = { timeout: 15_000 }

/** A promise the test settles: the instance's refetch held in flight. */
function held<T>() {
  let release: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function renderOn(
  gate: Gate,
  tools: Record<string, unknown>,
  client: QueryClient = createTestQueryClient(),
) {
  const contexts: string[] = []
  const actions: Array<{ type: string; name?: string; arguments?: unknown; prompt?: unknown }> = []
  render(
    <NavProvider value={vi.fn()}>
      <TestViewHost
        tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, ...tools }}
        client={client}
        onModelContext={(text) => contexts.push(text)}
        onHostAction={(action) => actions.push(action as (typeof actions)[number])}
      >
        <InstanceDetailWidget
          data={RETRYABLE_INSTANCE}
          processInstanceId={RETRYABLE_INSTANCE.instance.id}
          engine="c8"
          dialect="c8"
        />
      </TestViewHost>
    </NavProvider>,
  )
  return { contexts, actions }
}

/** The incidents' tab, then its own incident's Retry, focused, clicked and confirmed. */
async function retryConfirmed() {
  fireEvent.mouseDown(screen.getByRole("tab", { name: /^Incidents/ }))
  const row = await screen.findByRole("row", { name: /Charge card/ })
  const retry = await within(row).findByRole("button", { name: /^Retry \(/ })
  retry.focus()
  fireEvent.click(retry)
  const dialog = await screen.findByRole("alertdialog")
  fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }))
  return { row, dialog }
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

const RETRIED =
  "Incident in instance DSP-3001 retried. The cluster's lists show it a few seconds later."

/** The bar's "as of" stamp, its whole instant in its title: it changes with each fresh read. */
const stamp = () => document.querySelector<HTMLElement>('[data-slot="freshness-stamp"]')?.title

/** The job failed again after the retry: a new incident, under a key of its own. */
const RAISED_AGAIN = { ...RETRIED_INCIDENT, id: "2251799813685599" }

describe("after the cockpit retried a cluster's incident", RENDER, () => {
  it("writes by its key, says it once, keeps focus in the list, and its done mark while the lists lag", async () => {
    const written: unknown[] = []
    const reads = [held<InstanceDetailData>(), held<InstanceDetailData>()]
    let read = 0
    const client = createTestQueryClient()
    renderOn(
      await gateWhere(true),
      {
        engine_retry_incident: (args: unknown) => {
          written.push(args)
          return { success: true, incidentId: RETRIED_INCIDENT.id, retries: 1 }
        },
        [ENGINE_INSTANCE_DETAIL_DATA]: () => reads[read++]?.promise ?? new Promise(() => undefined),
      },
      client,
    )
    const { row } = await retryConfirmed()

    await waitFor(() => expect(saying(RETRIED)).toHaveLength(1))
    expect(saying(RETRIED)[0].dataset.slot).toBe("toast-viewport")
    expect(written).toEqual([{ incidentId: RETRIED_INCIDENT.id, engine: "c8" }])
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(within(row).getByText("Retry scheduled")).toBeTruthy()
    expect(saying("Retry scheduled")).toEqual([])
    // The row opens nothing on a cluster and its control gave way: focus stays in the list.
    const active = document.activeElement
    expect(active).not.toBe(document.body)
    expect(active?.closest('[role="tabpanel"]')).not.toBeNull()

    // The export lags: a fresh read still holds the resolved incident open. Its mark holds, and
    // no second retry is offered on it.
    const before = stamp()
    reads[0].release({ ...RETRYABLE_INSTANCE, fetchedAt: "2026-11-30T12:00:05.000Z" })
    await waitFor(() => expect(stamp()).not.toBe(before))
    expect(within(row).getByText("Retry scheduled")).toBeTruthy()
    expect(within(row).queryByRole("button", { name: /^Retry/ })).toBeNull()

    // The export caught up: the incident is gone, and the job, failed again, raised a new one.
    void client.invalidateQueries({ queryKey: ["engine:instance-detail"] })
    reads[1].release({
      ...RETRYABLE_INSTANCE,
      incidents: [CALLED_INCIDENT, RAISED_AGAIN],
      fetchedAt: "2026-11-30T12:00:10.000Z",
    })
    await waitFor(() => expect(screen.queryByText("Retry scheduled")).toBeNull())
    const again = await screen.findByRole("row", { name: /Charge card/ })
    expect(await within(again).findByRole("button", { name: /^Retry \(/ })).toBeTruthy()
  })

  it("words a refusal in the incident's state in its dialog, the cluster's reason under Details", async () => {
    const refusal =
      "[rejected] Incident 2251799813685502 is not open on this cluster, so Pulse retried nothing."
    renderOn(await gateWhere(true), {
      engine_retry_incident: () => ({ isError: true, content: [{ type: "text", text: refusal }] }),
      [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
    })
    const { dialog } = await retryConfirmed()

    await waitFor(() => expect(dialog.textContent).toContain("The change was refused"))
    expect(dialog.textContent).toContain("You'll find why and what to do instead under Details.")
    expect(dialog.textContent).not.toContain("Something went wrong")
  })

  it("tells the model the cluster takes the retry, and the hand-off plans a fix", async () => {
    const { contexts, actions } = renderOn(await gateWhere(true), {})
    await waitFor(() =>
      expect(
        contexts.some((text) => /readOnly=false/.test(text) && /retries an incident/.test(text)),
      ).toBe(true),
    )
    fireEvent.click(await screen.findByRole("button", { name: /^Find cause in chat/ }))
    const prompt = JSON.stringify(actions.find((action) => action.type === "sendFollowUp"))
    expect(prompt).toContain("Show me the plan")
    expect(prompt).not.toContain("This connection cannot change the engine")
  })
})

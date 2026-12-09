// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_LIST_ENGINES,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { InstanceDetailData } from "../view-models.js"
import {
  type Gate,
  RETRIED_INCIDENT,
  RETRYABLE_INSTANCE,
  gateWhere,
} from "./cluster-retry.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { NavProvider } from "./navigation.js"
import { PagedIncidentTable } from "./process-incidents/paged-incident-table.js"

/**
 * The retry of a cluster's incident in the cockpit's instance view (#842 S6), under the gate feed's
 * real answer: shown on its own incident of a job without retries where the cluster takes writes,
 * asking first (W7) with the incident, its type, its instance, its business key and the engine
 * named, then `engine_retry_incident` by the incident's key; its outcome said once by its toast,
 * focus kept in the list, its done mark while the cluster's lists lag. Hidden, never disabled, on a
 * read-only cluster, on a host that writes nothing, on an incident a retry does not take, and every
 * Camunda 7 write stays off the cluster (its variables' edit is the contract's, #842 S9).
 */

afterEach(cleanup)

const RENDER = { timeout: 15_000 }

interface Place {
  gate: Gate
  data?: InstanceDetailData
  tools?: Record<string, unknown>
  writes?: boolean
  locale?: string
}

function renderOn({ gate, data = RETRYABLE_INSTANCE, tools = {}, writes, locale = "en" }: Place) {
  const contexts: string[] = []
  render(
    <LocaleProvider locale={locale}>
      <NavProvider value={vi.fn()}>
        <TestViewHost
          tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, ...tools }}
          client={createTestQueryClient()}
          locale={locale}
          onModelContext={(text) => contexts.push(text)}
          {...(writes === undefined ? {} : { writes })}
        >
          <InstanceDetailWidget
            data={data}
            processInstanceId={data.instance.id}
            engine="c8"
            dialect="c8"
          />
        </TestViewHost>
      </NavProvider>
    </LocaleProvider>,
  )
  return { contexts }
}

const incidentsTab = () => fireEvent.mouseDown(screen.getByRole("tab", { name: /^Incidents/ }))
const ownRow = () => screen.findByRole("row", { name: /Charge card/ })
const calledRow = () => screen.getByRole("row", { name: /Print shipping label/ })
const retryIn = async (row: HTMLElement) => within(row).findByRole("button", { name: /^Retry \(/ })

describe("the retry of a cluster's incident in the cockpit", RENDER, () => {
  it("shows on its own incident a retry takes, where the cluster takes writes, and nowhere else", async () => {
    renderOn({ gate: await gateWhere(true) })
    incidentsTab()
    expect(await retryIn(await ownRow())).toBeTruthy()
    expect(within(calledRow()).queryByRole("button", { name: /^Retry/ })).toBeNull()
    // Every Camunda 7 write stays off the cluster: suspend, a task. A variable's edit there is the
    // contract's change (#842 S9, cluster-variables.test.tsx), its cut value none, and its Cancel
    // the contract's cancel of a root instance under admin (S8, cluster-cancel.test.tsx).
    expect(screen.queryByRole("button", { name: /^Suspend$/ })).toBeNull()
    expect(screen.getByRole("button", { name: /^Cancel instance$/ })).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole("tab", { name: /^Variables/ }))
    expect(await screen.findByRole("button", { name: "Edit orderId" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Edit payload" })).toBeNull()
  })

  it("is hidden on a read-only cluster, on a host that writes nothing, and on an incident it does not take", async () => {
    for (const place of [
      { gate: await gateWhere(false) },
      { gate: await gateWhere(true), writes: false },
      {
        gate: await gateWhere(true),
        data: { ...RETRYABLE_INSTANCE, incidents: [{ ...RETRIED_INCIDENT, recovery: null }] },
      },
    ]) {
      renderOn(place)
      incidentsTab()
      const row = await ownRow()
      await screen.findByRole("button", { name: /^Find cause in chat/ })
      expect(within(row).queryByRole("button", { name: /^Retry/ })).toBeNull()
      cleanup()
    }
  })

  it("asks first, naming the incident, its type, its instance, the engine and its environment", async () => {
    const engines = { engines: [{ id: "c8", environment: "prod" }] }
    renderOn({ gate: await gateWhere(true), tools: { [ENGINE_LIST_ENGINES]: engines } })
    incidentsTab()
    fireEvent.click(await retryIn(await ownRow()))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Retry this incident?")).toBeTruthy()
    expect(dialog.textContent).toContain(
      "Pulse sets the job's retries to 1 and marks the incident as resolved, so a worker runs the job again.",
    )
    for (const line of [
      ["Incident", RETRIED_INCIDENT.id],
      ["Type", "Job no retries"],
      ["Business key", "DSP-3001"],
      ["Process instance", "…13685300"],
      ["Engine", "c8"],
      ["Environment", "PROD"],
    ]) {
      expect(dialog.textContent).toContain(line.join(""))
    }
    expect(within(dialog).getByRole("button", { name: "Retry" })).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Keep open" })).toBeTruthy()
  })

  it("asks first in a process's activity group too, its row's title saying what it does", async () => {
    const page = {
      processDefinitionKey: "pulse-dispatch",
      activityId: "Activity_Charge",
      incidents: [RETRIED_INCIDENT],
      totalCount: 1,
      next: null,
      engineId: "c8",
    }
    render(
      <TestViewHost
        tools={{
          [ENGINE_WIDGET_ACTIONS_DATA]: await gateWhere(true),
          [ENGINE_ACTIVITY_INCIDENTS_DATA]: page,
        }}
        client={createTestQueryClient()}
      >
        <PagedIncidentTable
          processDefinitionKey="pulse-dispatch"
          activityId="Activity_Charge"
          engine="c8"
          onAnalyze={vi.fn()}
        />
      </TestViewHost>,
    )
    const retry = await screen.findByRole("button", { name: /^Retry \(/ })
    expect(retry.title).toBe(
      "Sets the job's retries to 1 and marks the incident as resolved, so a worker runs the job again.",
    )
    fireEvent.click(retry)
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Retry this incident?")).toBeTruthy()
  })

  it("asks in German, the words of the glossary", async () => {
    renderOn({ gate: await gateWhere(true), locale: "de" })
    fireEvent.mouseDown(screen.getByRole("tab", { name: /^Incidents/ }))
    const row = await screen.findByRole("row", { name: /Charge card/ })
    fireEvent.click(await within(row).findByRole("button", { name: /^Neu versuchen \(/ }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("Diesen Incident neu versuchen?")).toBeTruthy()
    expect(dialog.textContent).toContain(
      "Pulse setzt die Versuche des Jobs auf 1 und markiert den Incident als gelöst, damit ein Worker den Job neu ausführt.",
    )
    expect(dialog.textContent).toContain("GeschäftsschlüsselDSP-3001")
    expect(within(dialog).getByRole("button", { name: "Offen lassen" })).toBeTruthy()
  })
})

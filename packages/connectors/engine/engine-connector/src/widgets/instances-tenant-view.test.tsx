// @vitest-environment happy-dom
/**
 * The tenant a key's instance list reads, where its answer names one (#767, slice C3): a cluster's
 * list of a key in several tenants reads one, a list a process opened in its tenant reads that one
 * on either dialect. The bar names it beside the key, the runs in none as such, and the view's
 * model context names it as the cockpit's does (`onlyTenant`, `withoutTenantId`). In English and
 * German.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../tool-names.js"
import type { EngineDialect, ListTenant, ProcessInstancesData } from "../view-models.js"
import { ProcessInstancesView } from "./process-instances/list.js"

afterEach(cleanup)

/** A first page of pulse-label, in the tenant `onlyTenant` names where it names one. */
function labelPage(onlyTenant: ListTenant | undefined): ProcessInstancesData {
  return {
    processDefinitionKey: "pulse-label",
    ...(onlyTenant === undefined ? {} : { onlyTenant }),
    processDefinitionName: "Label printing",
    namesDefinitionId: "pulse-label:1:pulse-label",
    totalCount: 1,
    returnedCount: 1,
    allCount: 1,
    withIncidentCount: 0,
    suspendedCount: null,
    instances: [
      {
        id: "2251799813685301",
        businessKey: "LBL-1",
        processDefinitionKey: "pulse-label",
        processDefinitionName: "Label printing",
        version: 1,
        suspended: false,
        hasIncident: false,
        startTime: "2026-11-30T09:15:00.000Z",
      },
    ],
    filters: {},
    fetchedAt: "2026-11-30T10:00:00.000Z",
    engineId: "c8",
  }
}

/** The list over `data` in `locale` on an engine of `dialect`, its model contexts recorded. */
function renderList(
  data: ProcessInstancesData,
  locale: "en" | "de" = "en",
  dialect: EngineDialect = "c8",
) {
  const contexts: string[] = []
  render(
    <TestViewHost
      locale={locale}
      tools={{ [ENGINE_PROCESS_INSTANCES_DATA]: () => data }}
      onModelContext={(text) => contexts.push(text)}
    >
      <ProcessInstancesView
        data={data}
        processDefinitionKey="pulse-label"
        engine="c8"
        dialect={dialect}
      />
    </TestViewHost>,
  )
  return contexts
}

describe("the tenant a key's instance list reads", () => {
  it.each([
    ["en", "pulse-north", "Tenant pulse-north"],
    ["en", null, "No tenant"],
    ["de", "pulse-north", "Mandant pulse-north"],
    ["de", null, "Ohne Mandant"],
  ] as const)("names it in the bar (%s, %s)", async (locale, tenant, words) => {
    renderList(labelPage(tenant), locale)
    const bar = (await screen.findByText("pulse-label", { selector: ".font-mono" })).parentElement
    expect(bar?.textContent).toContain(words)
  })

  it("names it on Camunda 7 too, where a process opened the list in its tenant", async () => {
    renderList(labelPage("pulse-south"), "en", "c7")
    expect(await screen.findByText("Tenant pulse-south")).toBeDefined()
  })

  it("names none where the answer names none, the key's whole list", async () => {
    renderList(labelPage(undefined))
    await screen.findByText("pulse-label", { selector: ".font-mono" })
    expect(screen.queryByText(/^Tenant /)).toBeNull()
    expect(screen.queryByText("No tenant")).toBeNull()
  })

  it.each([
    ["pulse-north", 'onlyTenant="pulse-north"'],
    [null, "withoutTenantId=true"],
  ] as const)("names %s to the model as the cockpit does", async (tenant, words) => {
    const contexts = renderList(labelPage(tenant))
    await waitFor(() => expect(contexts.at(-1)).toContain(words))
  })
})

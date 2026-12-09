// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import { C8_PROD, PROD_1 } from "./incidents.test-support.js"
import { callsOf, engineList, settled, start, stopPage } from "./page.test-support.js"

/**
 * The incident screen on the page (#671 S7a, the design's 2.1 and 2.2): `/app/incidents` opens it
 * in the frame, the navigation's entry Incidents under Start current there whatever the filter, its
 * h1 titling the document; a cause and a process are subjects, a new entry of the history with the
 * focus on the new heading, while a filter names the entry anew and a process picked keeps the
 * focus at its select; Back returns to the list.
 */

afterEach(stopPage)

const LIST = {
  engines: [
    { id: "prod-1", environment: "default", dialect: "c7" },
    { id: "c8-prod", environment: "default", dialect: "c8" },
  ],
}

const ANSWERS: Readonly<Record<string, unknown>> = { "prod-1": PROD_1, "c8-prod": C8_PROD }

/** The server: its engine list, each engine's cause list, a verdict and diagrams without XML. */
const server = () => ({
  call: ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
    const answer = (structuredContent: unknown) =>
      Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })
    if (name === "engine_list_engines") return Response.json(engineList(LIST))
    if (name === CAUSES_FEED) return answer(ANSWERS[String(args?.engine)])
    if (name === "engine_screen_verdict_data") return answer({ status: "warning" })
    return name === "engine_bpmn_xml_data" ? answer({ bpmnXml: null }) : undefined
  },
})

const navigation = () =>
  within(document.querySelector<HTMLElement>("[data-slot=page-side]")!).getByRole("navigation", {
    name: "Pulse",
  })
const current = () =>
  within(navigation())
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => [link.textContent, link.getAttribute("href")])

describe("the incident screen on the page", () => {
  it("opens at /app/incidents, its entry under Start current whatever the filter, its h1 the title", async () => {
    const env = await start("/app/incidents?type=failedJob&junk=1", server())
    expect(await screen.findByRole("heading", { level: 1, name: "Incidents" })).toBeTruthy()
    expect(current()).toEqual([["Incidents", "/app/incidents"]])
    // The canonical address replaced the one read, the parameter it does not read dropped.
    expect(env.browser.writes.at(-1)).toMatchObject({
      entry: "replace",
      url: "/app/incidents?type=failedJob",
    })
    await waitFor(() => expect(document.title).toBe("Incidents · Pulse"))
    expect(callsOf(env.fetch, CAUSES_FEED)).toEqual(
      expect.arrayContaining([
        { engine: "prod-1", incidentType: "failedJob" },
        { engine: "c8-prod", incidentType: "failedJob" },
      ]),
    )
  })

  it("opens a cause in a new entry, its heading focused, and Back returns to the list", async () => {
    const env = await start("/app/incidents", server())
    const table = await screen.findByRole("table", { name: "Incidents by cause" })
    const [row] = within(table).getAllByRole("row", { name: /^Failed job at charge in Order/ })
    await act(async () => {
      fireEvent.keyDown(row, { key: "Enter" })
    })
    await settled()
    const cause =
      "/app/incidents?process=order&element=charge&type=failedJob&signature=charge+failed"
    expect(env.browser.writes.at(-1)).toMatchObject({ entry: "push", url: cause })
    const heading = await screen.findByRole("heading", { level: 1, name: "charge" })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(current()).toEqual([["Incidents", "/app/incidents"]])
    await env.browser.back("/app/incidents")
    expect(await screen.findByRole("heading", { level: 1, name: "Incidents" })).toBeTruthy()
  })

  it("names the entry anew for a type and pushes one for a process, the focus kept at the select", async () => {
    const env = await start("/app/incidents", server())
    const type = await screen.findByRole("combobox", { name: "Incident type" })
    await act(async () => {
      fireEvent.change(type, { target: { value: "failedJob" } })
    })
    await settled()
    expect(env.browser.writes.at(-1)).toMatchObject({
      entry: "replace",
      url: "/app/incidents?type=failedJob",
    })
    const process = screen.getByRole("combobox", { name: "Process" })
    process.focus()
    await act(async () => {
      fireEvent.change(process, { target: { value: JSON.stringify(["order", null]) } })
    })
    await settled()
    expect(env.browser.writes.at(-1)).toMatchObject({
      entry: "push",
      url: "/app/incidents?process=order&type=failedJob",
    })
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Process" }))
  })

  it("keeps the address of a search too long to search, and drops its words with the search cleared", async () => {
    const env = await start("/app/incidents?q=charge", server())
    const search = await screen.findByRole("searchbox", { name: "Search causes" })
    await act(async () => {
      fireEvent.change(search, { target: { value: "x".repeat(257) } })
      fireEvent.keyDown(search, { key: "Enter" })
    })
    await settled()
    // Nothing searched: the address the page opened at stays as it was.
    expect(env.browser.writes).toEqual([])
    expect(search.getAttribute("aria-invalid")).toBe("true")
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    })
    await settled()
    expect(env.browser.writes.at(-1)).toMatchObject({ entry: "replace", url: "/app/incidents" })
    expect((search as HTMLInputElement).value).toBe("")
    expect(search.getAttribute("aria-invalid")).toBeNull()
    expect(screen.queryByText(/^A search has at most/)).toBeNull()
  })
})

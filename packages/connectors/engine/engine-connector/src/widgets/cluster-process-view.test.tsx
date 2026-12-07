// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import {
  TestViewHost,
  createTestQueryClient,
  type HostAction,
} from "@miragon/pulse-widget-shell/widgets"
import { LocaleProvider } from "@miragon/pulse-ui"
import type { DiagramDecoration } from "@miragon/pulse-ui/bpmn"
import {
  ENGINE_ACTIVITY_STATISTICS_DATA,
  ENGINE_BPMN_XML_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
} from "../tool-names.js"
import type { ProcessIncidentsData } from "../view-models.js"
import type * as DiagramModule from "./bpmn-diagram.js"
import { CLUSTER_PROCESS } from "./cluster-process.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"
import { triageProcessHandOff } from "./process-incidents/header.js"
import { ProcessDefinitionView } from "./process-incidents/view.js"

/**
 * The cockpit's process of a Camunda 8 cluster (#767, slice C4), from what its feed sends
 * (cluster-process.test-support.ts): its counts a lower bound where the cluster's scan held more,
 * "—" where a cluster holds none (the affected activities beside an undivided container) or a
 * count failed (jobs without retries, a lower bound where counted and a drill to the jobs view),
 * its diagram and "Running" drawn from the counts per element in its payload, each element's jobs
 * without retries among its values (#841 J6), never
 * Camunda 7's feed, "Throughput" saying why it has none, and its incidents by activity saying
 * where they show, by what the flow draws; an affected activity only older versions have named
 * under its tile and handed to the chat, as on Camunda 7; a version deployed between two reads, and
 * counts not read, said in words, a caption naming another version than the latest without
 * "latest". No control writes, in English and German.
 */

let queryClient = createTestQueryClient()

// bpmn-js needs a real layout engine: the stub records what the flow asks it to draw.
const drawn: Array<{ definitionId: string; decorations: readonly DiagramDecoration[] }> = []
vi.mock("./bpmn-diagram.js", async (importOriginal) => ({
  ...(await importOriginal<typeof DiagramModule>()),
  BpmnDiagram: (props: { definitionId: string; decorations?: readonly DiagramDecoration[] }) => {
    drawn.push({ definitionId: props.definitionId, decorations: props.decorations ?? [] })
    return <div data-testid="diagram" data-definition={props.definitionId} />
  },
}))

afterEach(() => {
  cleanup()
  drawn.length = 0
  queryClient = createTestQueryClient()
})

function renderProcess(
  data: ProcessIncidentsData = CLUSTER_PROCESS,
  {
    focus,
    locale = "en",
    go = () => {},
  }: { focus?: "incidents"; locale?: string; go?: (intent: NavIntent) => void } = {},
) {
  const actions: HostAction[] = []
  render(
    <LocaleProvider locale={locale}>
      <TestViewHost
        tools={{
          [ENGINE_PROCESS_INCIDENTS_DATA]: data,
          [ENGINE_BPMN_XML_DATA]: {
            processDefinitionId: data.diagramDefinitionId,
            bpmnXml: "<x/>",
          },
        }}
        client={queryClient}
        locale={locale}
        onHostAction={(action) => actions.push(action)}
      >
        <NavProvider value={go}>
          <ProcessDefinitionView
            data={data}
            processDefinitionKey={data.processDefinitionKey}
            engine="orders-c8"
            focus={focus}
          />
        </NavProvider>
      </TestViewHost>
    </LocaleProvider>,
  )
  const calls = (name: string) =>
    actions.flatMap((a) => (a.type === "callTool" && a.name === name ? [a.args] : []))
  return { calls }
}

/** The cluster's process whose one incident is at an activity only older versions have. */
const OLDER_ONLY: ProcessIncidentsData = {
  ...CLUSTER_PROCESS,
  incidentCount: 1,
  incidentCountAtLeast: undefined,
  affectedDiagramActivityCount: 0,
  affectedActivityCount: 1,
  elements: {
    definitionId: "2251799813685326",
    version: 2,
    versionsCounted: 2,
    decorations: [],
    activities: [
      {
        activityId: "Activity_Removed",
        activityName: "Check stock",
        inDiagram: false,
        running: 0,
        incidents: 1,
        incidentsInCalledInstances: 0,
        failedJobs: 0,
        openTasks: 0,
      },
    ],
  },
}

/** Where a cluster's incidents show: the flow's counts per element, else the incidents overview. */
const NOTE_EN =
  "Pulse could not tell this cluster's incidents by activity. The process flow above counts them per element, and Running lists every element, those only older versions have too."
const UNCOUNTED_NOTE =
  "Pulse could not tell this cluster's incidents by activity, and the process flow above shows no counts per element. Look at the incidents overview."

/** The KPI tile of `label`. */
const tile = (label: string) =>
  within(screen.getByRole("group", { name: "Process health" }))
    .getByText(label)
    .closest<HTMLElement>('[data-slot="kpi-strip"] > div > *')

/** Picks the flow's mode `name` in its switch, named `group` in the view's language. */
const mode = async (name: string, group = "Process flow display") =>
  fireEvent.click(
    within(await screen.findByRole("radiogroup", { name: group })).getByRole("radio", {
      name: new RegExp(`^${name}`),
    }),
  )

describe("the cockpit's process of a Camunda 8 cluster", () => {
  it("counts a lower bound as one, and says what a cluster holds none of as —, never 0", () => {
    renderProcess()
    expect(tile("Running")?.textContent).toContain("3")
    expect(tile("Open incidents")?.textContent).toContain("≥ 3")
    expect(tile("Jobs without retries")?.textContent).toContain("—")
    expect(tile("Affected activities")?.textContent).toContain("—")
    // Jobs without retries whose count failed open nothing.
    expect(screen.queryByRole("button", { name: /Jobs without retries/ })).toBeNull()
  })

  it("counts its jobs without retries, a lower bound where the cluster stopped, and drills to them (#841 J5)", () => {
    const go = vi.fn<(intent: NavIntent) => void>()
    renderProcess({ ...CLUSTER_PROCESS, failedJobs: 10_000, failedJobsAtLeast: true }, { go })
    expect(tile("Jobs without retries")?.textContent).toMatch(/≥\s10,000/u)
    fireEvent.click(screen.getByRole("button", { name: /Jobs without retries/ }))
    expect(go).toHaveBeenCalledWith({
      type: "jobs",
      processDefinitionKey: "order",
      failedOnly: true,
    })
  })

  it("draws each element's root incidents and an undivided container's together, from its payload", async () => {
    const { calls } = renderProcess()
    expect(await screen.findByTestId("diagram")).toBeTruthy()
    expect(drawn.at(-1)).toEqual({
      definitionId: "2251799813685326",
      decorations: [
        {
          elementId: "Activity_ChargePayment",
          counts: [{ kind: "incidents", count: 1, scope: "withIncident" }],
          incident: true,
        },
        {
          elementId: "Activity_Ship",
          counts: [
            {
              kind: "incidentsInCalledInstances",
              count: 2,
              scope: "withIncident",
              undivided: true,
            },
          ],
          incident: false,
        },
      ],
    })
    await mode("Running")
    const values = await screen.findByRole("region", { name: "Values per activity" })
    const ship = within(values).getByRole("row", { name: /Ship order/ })
    expect(ship.textContent).toContain(
      "2 incidents together, here, inside it and in called instances",
    )
    // Each element's jobs without retries as on Camunda 7, a lower bound as one (#841 J6), and
    // its open user tasks (U3), the columns a narrow region drops as Camunda 7's (its cells' rule).
    const head = values.querySelector("thead")?.textContent
    expect(head).toContain("Jobs without retries")
    expect(head).toContain("Open user tasks")
    const rules = values.closest("[data-list-table]")?.querySelector("style")?.textContent ?? ""
    expect(rules).toContain(":nth-child(5) { display: none; }")
    expect(rules).toContain(":nth-child(6) { display: none; }")
    const cellsOf = (row: HTMLElement) =>
      [...row.querySelectorAll("td")].map((cell) => cell.textContent).slice(1)
    expect(cellsOf(ship)).toEqual(["≥ 1", "—", "—", "≥ 1", "0"])
    const charge = within(values).getByRole("row", { name: /Charge payment/ })
    expect(cellsOf(charge)).toEqual(["0", "1", "0", "1", "0"])
    const review = within(values).getByRole("row", { name: /Review order/ })
    expect(cellsOf(review)).toEqual(["2", "0", "0", "0", "2"])
    expect(drawn.at(-1)?.decorations).toEqual(CLUSTER_PROCESS.elements?.decorations)
    expect(calls(ENGINE_ACTIVITY_STATISTICS_DATA)).toEqual([])
  })

  it("says an element's jobs without retries whose count failed as —, its other values as read", async () => {
    const { elements } = CLUSTER_PROCESS
    if (!elements) return expect.fail("the payload counts per element")
    const activities = elements.activities.map((row) => ({ ...row, failedJobs: null }))
    renderProcess({ ...CLUSTER_PROCESS, elements: { ...elements, activities } })
    await mode("Running")
    const values = await screen.findByRole("region", { name: "Values per activity" })
    const charge = within(values).getByRole("row", { name: /Charge payment/ })
    expect([...charge.querySelectorAll("td")].map((cell) => cell.textContent).slice(1)).toEqual([
      "0",
      "1",
      "0",
      "—",
      "0",
    ])
  })

  it("says each element's open user tasks, a lower bound as one, — where they are unknown", async () => {
    const { elements } = CLUSTER_PROCESS
    if (!elements) return expect.fail("the payload counts per element")
    const activities = elements.activities.map((row) =>
      row.activityId === "Activity_ReviewOrder"
        ? { ...row, openTasks: 10_000, openTasksAtLeast: true as const }
        : { ...row, openTasks: null },
    )
    renderProcess({ ...CLUSTER_PROCESS, elements: { ...elements, activities } })
    await mode("Running")
    const values = await screen.findByRole("region", { name: "Values per activity" })
    const tasksOf = (name: RegExp) =>
      [...within(values).getByRole("row", { name }).querySelectorAll("td")].at(-1)?.textContent
    expect(tasksOf(/Review order/)).toMatch(/^≥\s10,000$/u)
    expect(tasksOf(/Charge payment/)).toBe("—")
  })

  it("says why a cluster has no throughput, and reads none", async () => {
    const { calls } = renderProcess()
    await mode("Throughput")
    expect(
      await screen.findByText(
        "Throughput needs what each element passed in 30 days, which Pulse does not read from a Camunda 8 cluster.",
      ),
    ).toBeTruthy()
    expect(calls(ENGINE_ACTIVITY_STATISTICS_DATA)).toEqual([])
  })

  it.each([undefined, "incidents"] as const)(
    "says where its incidents show instead of listing them by activity (focus %s), with no control that writes",
    (focus) => {
      renderProcess(CLUSTER_PROCESS, { focus })
      expect(screen.getByText(NOTE_EN)).toBeTruthy()
      const names = screen.getAllByRole("button").map((button) => button.textContent ?? "")
      expect(names.filter((name) => /Retry|Resolve|Set retries/i.test(name))).toEqual([])
    },
  )

  it("says a version deployed between the reads, and counts it could not read", async () => {
    const elements = CLUSTER_PROCESS.elements ?? null
    renderProcess({ ...CLUSTER_PROCESS, elements: elements && { ...elements, version: 3 } })
    expect(
      await screen.findByText(
        "The counts are of version 3: a version was deployed while this view read the process.",
      ),
    ).toBeTruthy()
    cleanup()
    renderProcess({ ...CLUSTER_PROCESS, elements: null })
    expect(
      await screen.findByText(
        "Pulse could not count this process's elements on their own, so the diagram shows no counts.",
      ),
    ).toBeTruthy()
    expect(drawn.at(-1)?.decorations).toEqual([])
  })

  it("names an affected activity only older versions have under its tile, in Running and to the chat", async () => {
    renderProcess(OLDER_ONLY)
    const activities = tile("Affected activities")
    expect(activities?.textContent).toContain("0")
    expect(activities?.textContent).toContain("+1 only in older versions")
    expect(screen.getByText(NOTE_EN)).toBeTruthy()
    await mode("Running")
    const values = await screen.findByRole("region", { name: "Values per activity" })
    expect(within(values).getByRole("row", { name: /Check stock/ }).textContent).toContain(
      "only in older versions",
    )
    expect(triageProcessHandOff(OLDER_ONLY, "orders-c8").facts).toMatchObject({
      affectedDiagramActivities: 0,
      diagramActivities: 6,
      affectedOnlyInOlderVersions: 1,
    })
  })

  it.each([
    ["no counts per element", { elements: null }],
    ["no diagram", { diagramDefinitionId: null }],
  ] as const)("says where its incidents show where the flow draws %s", (_, change) => {
    renderProcess({ ...CLUSTER_PROCESS, ...change })
    expect(screen.getByText(UNCOUNTED_NOTE)).toBeTruthy()
    expect(screen.queryByText(NOTE_EN)).toBeNull()
  })

  it("captions counts on another version's diagram without latest", async () => {
    const elements = CLUSTER_PROCESS.elements ?? null
    renderProcess({ ...CLUSTER_PROCESS, elements: elements && { ...elements, version: 1 } })
    expect(await screen.findByText("diagram v1")).toBeTruthy()
    expect(screen.queryByText(/\(latest\)/)).toBeNull()
    await mode("Running")
    expect(await screen.findByText("diagram v1 · running now, counts span 2 versions")).toBeTruthy()
  })

  it("speaks German", async () => {
    renderProcess(CLUSTER_PROCESS, { locale: "de" })
    expect(
      screen.getByText(
        "Pulse konnte die Incidents dieses Clusters nicht nach Aktivität aufteilen. Der Prozessablauf darüber zählt sie je Element, und „Laufend“ listet jedes Element, auch die, die nur ältere Versionen haben.",
      ),
    ).toBeTruthy()
    await mode("Durchlauf", "Anzeige des Prozessablaufs")
    expect(
      await screen.findByText(
        "Der Durchlauf braucht, was jedes Element in 30 Tagen durchlaufen hat, und das liest Pulse aus einem Camunda-8-Cluster nicht.",
      ),
    ).toBeTruthy()
  })

  it("hands the chat its counts as read: a lower bound, read-only, the elements that hold incidents", () => {
    const counted = { ...CLUSTER_PROCESS, failedJobs: 10_000, failedJobsAtLeast: true as const }
    const { facts } = triageProcessHandOff(counted, "orders-c8")
    expect(facts).toMatchObject({
      openRootIncidents: 3,
      openRootIncidentsAtLeast: true,
      failedJobs: 10_000,
      failedJobsAtLeast: true,
      readOnly: true,
      problemActivities: ["Activity_Ship", "Activity_ChargePayment"],
    })
    expect(triageProcessHandOff(CLUSTER_PROCESS, "orders-c8").facts?.failedJobs).toBeNull()
  })
})

import { describe, expect, it } from "vitest"
import { fakePort, type Route } from "./testing/fake-port.js"
import { instancesWithIncident, LISTED_WITH_INCIDENT_MOST, WITH_INCIDENT } from "./with-incident.js"

const PAGE = 500

function instance(id: string, definitionId = "order:1:a") {
  return { id, definitionId, suspended: false }
}

/** The runtime's listing of `count` instances with an open incident, paged as it is asked. */
function listingOf(count: number): Route {
  const all = Array.from({ length: count }, (_, at) => instance(`p${String(at).padStart(5, "0")}`))
  return ({ query }) =>
    all.slice(Number(query.firstResult), Number(query.firstResult) + Number(query.maxResults))
}

/** Where each request of the listing started. */
function startsOf(calls: readonly { readonly input: { readonly query: object } }[]): string[] {
  return calls.map((call) => String((call.input.query as { firstResult?: string }).firstResult))
}

describe("instancesWithIncident", () => {
  it("asks the runtime for the scope's instances with an open incident, ordered by id", async () => {
    const port = fakePort({
      getProcessInstances: () => [instance("p1"), instance("p2", "order:2:b")],
    })

    const found = await instancesWithIncident(port, {
      processDefinitionId: "order:1:a",
      processDefinitionKey: "order",
      businessKey: "B-1",
    })

    expect(found).toStrictEqual({
      instances: [
        { id: "p1", definitionId: "order:1:a" },
        { id: "p2", definitionId: "order:2:b" },
      ],
      stopped: false,
    })
    expect(port.calls.map((call) => call.input.query)).toStrictEqual([
      {
        withIncident: "true",
        processDefinitionId: "order:1:a",
        processDefinitionKey: "order",
        businessKey: "B-1",
        sortBy: "instanceId",
        sortOrder: "asc",
        firstResult: "0",
        maxResults: String(PAGE),
      },
    ])
  })

  it("reads the whole engine when the scope names nothing, page by page", async () => {
    const port = fakePort({ getProcessInstances: listingOf(PAGE + 2) })

    const found = await instancesWithIncident(port, {})

    expect(found.instances).toHaveLength(PAGE + 2)
    expect(found.stopped).toBe(false)
    expect(port.calls.map((call) => call.input.query)).toStrictEqual([
      {
        ...WITH_INCIDENT,
        sortBy: "instanceId",
        sortOrder: "asc",
        firstResult: "0",
        maxResults: "500",
      },
      {
        ...WITH_INCIDENT,
        sortBy: "instanceId",
        sortOrder: "asc",
        firstResult: "500",
        maxResults: "500",
      },
    ])
  })

  it("keeps each instance once and drops a row without its id or its version", async () => {
    const port = fakePort({
      getProcessInstances: () => [
        instance("p1"),
        instance("p1"),
        { id: "p2" },
        { definitionId: "order:1:a" },
        { id: "", definitionId: "order:1:a" },
        instance("p3", "order:2:b"),
      ],
    })

    expect((await instancesWithIncident(port, {})).instances).toStrictEqual([
      { id: "p1", definitionId: "order:1:a" },
      { id: "p3", definitionId: "order:2:b" },
    ])
  })
})

describe("instancesWithIncident past its most", () => {
  it("is 5,000 instances, ten pages of 500", () => {
    expect(LISTED_WITH_INCIDENT_MOST).toBe(5000)
  })

  it("stops after ten requests at 5,000 of 12,000 and says it stopped", async () => {
    const port = fakePort({ getProcessInstances: listingOf(12_000) })

    const found = await instancesWithIncident(port, { processDefinitionId: "order:1:a" })

    expect(found.stopped).toBe(true)
    expect(found.instances).toHaveLength(5000)
    expect(found.instances.at(0)?.id).toBe("p00000")
    expect(found.instances.at(-1)?.id).toBe("p04999")
    expect(startsOf(port.calls)).toStrictEqual(
      Array.from({ length: 10 }, (_, page) => String(page * PAGE)),
    )
    expect(port.calls.every((call) => call.input.query.maxResults === "500")).toBe(true)
  })

  it("stops at a scope of exactly 5,000, which ten requests cannot tell from more", async () => {
    const port = fakePort({ getProcessInstances: listingOf(5000) })

    const found = await instancesWithIncident(port, {})

    expect(found).toMatchObject({ stopped: true })
    expect(found.instances).toHaveLength(5000)
    expect(port.calls).toHaveLength(10)
  })

  it("holds a scope of 4,999 whole after ten requests", async () => {
    const port = fakePort({ getProcessInstances: listingOf(4999) })

    const found = await instancesWithIncident(port, {})

    expect(found).toMatchObject({ stopped: false })
    expect(found.instances).toHaveLength(4999)
    expect(port.calls).toHaveLength(10)
  })

  it("keeps 5,000 and stops where the engine ignores the paging and answers more at once", async () => {
    const all = listingOf(6000)
    const port = fakePort({
      getProcessInstances: ({ query }) =>
        all({ pathArgs: [], query: { ...query, firstResult: "0", maxResults: "6000" } }),
    })

    const found = await instancesWithIncident(port, {})

    expect(found).toMatchObject({ stopped: true })
    expect(found.instances).toHaveLength(5000)
    expect(port.calls).toHaveLength(1)
  })
})

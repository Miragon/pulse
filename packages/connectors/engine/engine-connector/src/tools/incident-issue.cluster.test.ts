/**
 * engine_format_incident_issue on a Camunda 8 cluster (#841 M4): the module's tool over the engine
 * contract's runtime of a cluster alone (the kit's fake world, its incident reads and instance
 * search patched with a cluster's keys), as the server registers it. The draft is Camunda 7's,
 * built from the contract's reads: the open incident by its key with its version, its text where
 * it carries none, its instance's business key and Operate's address the profile names; a cluster
 * keeps no stacktrace apart from the incident's text, so a text of more than one line is the
 * draft's stacktrace, condensed, its first line the message, and one of a single line has none,
 * which the draft says and `unread` names. A Camunda 7 incident's id is refused before any runtime
 * is built, a key the contract reads no open incident by in words that tell an unknown key from
 * one the cluster lists no open incident by, and a failed read leads with the contract's failure.
 * The prompt that drafts through the tool registers beside it.
 */

import { describe, expect, it, vi } from "vitest"
import {
  type IncidentDetails,
  type IncidentId,
  type InstanceFilter,
  type InstanceSummary,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { clusterIncident, worldRuntime } from "../data/cluster-incidents.test-support.js"
import { ENGINE_FORMAT_INCIDENT_ISSUE } from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

const INCIDENT = clusterIncident(1)
const DETAILS: IncidentDetails = {
  kind: "errorMessage",
  text: INCIDENT.message,
  truncated: false,
}
const ORDER: InstanceSummary = {
  id: INCIDENT.instanceId,
  definition: INCIDENT.definition,
  state: "running",
  hasIncident: true,
  businessKey: "ORD-1002",
}
const OPERATE = "https://operate.example.com/operate"

interface Draft {
  title: string
  body: string
  suggestedRepository: string | null
  prefilledUrl: string | null
  nextStep: string
  unread: string[]
}

/** The cluster's reads of the draft, each counted, `patch` over them; the runtimes it builds. */
function cluster(patch: Partial<ProcessRuntime> = {}) {
  const reads = {
    getIncident: vi.fn((id: IncidentId) =>
      Promise.resolve(id === INCIDENT.id ? INCIDENT : undefined),
    ),
    getIncidentDetails: vi.fn((id: IncidentId) =>
      Promise.resolve(id === INCIDENT.id ? DETAILS : undefined),
    ),
    searchInstances: vi.fn((filter: InstanceFilter) =>
      Promise.resolve({ items: filter.instanceIds?.includes(ORDER.id) === true ? [ORDER] : [] }),
    ),
  }
  const built = vi.fn(() => worldRuntime({ ...reads, ...patch }))
  return { reads, built }
}

const draftOf = async (
  runtime: () => ProcessRuntime,
  incidentId: string = INCIDENT.id,
  options: Parameters<typeof clusterServer>[2] = {},
) =>
  (await clusterServer(runtime, undefined, options).call(ENGINE_FORMAT_INCIDENT_ISSUE, {
    incidentId,
  })) as unknown as Draft

/** The tool's error text for `incidentId`, the call's result an error. */
async function refusalOf(runtime: () => ProcessRuntime, incidentId: string) {
  const result = await clusterServer(runtime).result(ENGINE_FORMAT_INCIDENT_ISSUE, { incidentId })
  expect(result.isError).toBe(true)
  return result.content.map(({ text }) => text).join("")
}

describe("engine_format_incident_issue drafts a cluster's open incident", () => {
  it("as Camunda 7's draft, from the incident, its text and its instance's business key", async () => {
    const { reads, built } = cluster()
    const draft = await draftOf(built)
    expect(draft.title).toBe("[Bug]: Engine incident (JOB_NO_RETRIES) in pulse-order")
    expect(draft.body).toContain(
      "Engine incident `JOB_NO_RETRIES` was raised on activity `chargePayment` of process `pulse-order`.",
    )
    expect(draft.body).toContain("Engine message:\n\n```\nCard declined for order 1\n```")
    for (const row of [
      "| Incident ID | `9000001` |",
      "| Process definition ID | `2251799813685249` |",
      "| Process instance ID | `8000001` |",
      "| Business key | `ORD-1002` |",
      "| Tenant | `—` |",
      "| Timestamp | `2026-11-30T11:59:59.000Z` |",
      // A cluster answers root incidents alone: each is its own root cause.
      "| Root cause incident ID | `9000001` |",
    ]) {
      expect(draft.body).toContain(row)
    }
    expect(draft.body).toContain("_No stacktrace available._")
    expect(draft.body).toContain("### Process Engine\nCamunda 8")
    expect(draft.body).not.toContain("### Operate")
    expect(draft).toMatchObject({ suggestedRepository: null, prefilledUrl: null })
    expect(draft.unread).toEqual(["stacktrace"])
    expect(reads.getIncident.mock.calls).toEqual([[INCIDENT.id]])
    expect(reads.getIncidentDetails.mock.calls).toEqual([[INCIDENT.id]])
    expect(reads.searchInstances.mock.calls).toEqual([
      [{ instanceIds: [INCIDENT.instanceId] }, { limit: 1 }],
    ])
  })

  it("takes a worker's stack trace as the stacktrace, condensed, and its first line as the message", async () => {
    const trace = [
      "java.lang.IllegalStateException: the worker failed",
      "\tat io.miragon.shop.Worker.handle(Worker.java:42)",
      "\tat org.springframework.aop.Proxy.invoke(Proxy.java:7)",
      "Caused by: java.net.ConnectException: the card gateway is unreachable",
      "\tat io.miragon.shop.Gateway.connect(Gateway.java:7)",
    ].join("\n")
    const text: IncidentDetails = { kind: "errorMessage", text: trace, truncated: false }
    const draft = await draftOf(
      cluster({
        getIncident: () => Promise.resolve({ ...INCIDENT, message: trace, details: text }),
      }).built,
    )
    expect(draft.body).toContain(
      "Engine message:\n\n```\njava.lang.IllegalStateException: the worker failed\n```",
    )
    expect(draft.body).toContain(
      "Stacktrace (condensed — framework/JDK frames removed):\n\n```\n" +
        "java.lang.IllegalStateException: the worker failed\n" +
        "\tat io.miragon.shop.Worker.handle(Worker.java:42)\n" +
        "Caused by: java.net.ConnectException: the card gateway is unreachable\n" +
        "\tat io.miragon.shop.Gateway.connect(Gateway.java:7)\n" +
        "\t... 1 framework/internal frames trimmed\n```",
    )
    expect(draft.body).not.toContain("_No stacktrace available._")
    expect(draft.unread).toEqual([])
  })

  it("reads no text where the incident carries its own, as the cluster's incident does", async () => {
    const { reads, built } = cluster({
      getIncident: () => Promise.resolve({ ...INCIDENT, details: DETAILS }),
    })
    await draftOf(built)
    expect(reads.getIncidentDetails).not.toHaveBeenCalled()
  })

  it("links Operate's address the profile names, and keeps it out of the prefilled URL", async () => {
    const { built } = cluster()
    const draft = await draftOf(built, INCIDENT.id, {
      cockpitUrl: OPERATE,
      incidentIssueRepository: "acme/ops",
    })
    expect(draft.body).toContain(`### Operate\n\n${OPERATE}\n`)
    expect(draft.suggestedRepository).toBe("acme/ops")
    const prefilled = new URL(draft.prefilledUrl ?? "").searchParams.get("body") ?? ""
    expect(prefilled).toContain("| Business key | `ORD-1002` |")
    expect(prefilled).not.toContain("operate.example.com")
    expect(draft.nextStep).toContain('"acme/ops"')
  })

  it("says a business key the search does not list unknown, named in unread, and none as none", async () => {
    const unlisted = await draftOf(
      cluster({ searchInstances: () => Promise.resolve({ items: [] }) }).built,
    )
    expect(unlisted.body).toContain("| Business key | `unknown` |")
    expect(unlisted.unread).toEqual(["stacktrace", "businessKey"])
    const withoutKey: InstanceSummary = { ...ORDER, businessKey: undefined }
    const none = await draftOf(
      cluster({ searchInstances: () => Promise.resolve({ items: [withoutKey] }) }).built,
    )
    expect(none.body).toContain("| Business key | `—` |")
    expect(none.unread).toEqual(["stacktrace"])
  })

  it("bounds a worker's error text to its head and tail", async () => {
    const message = `HEAD-${"x".repeat(50_000)}-TAIL`
    const draft = await draftOf(
      cluster({ getIncident: () => Promise.resolve({ ...INCIDENT, message }) }).built,
    )
    expect(draft.body.length).toBeLessThan(10_000)
    expect(draft.body).toContain("HEAD-")
    expect(draft.body).toContain("-TAIL")
    expect(draft.body).toMatch(/… \[\d+ characters truncated\] …/)
  })
})

describe("engine_format_incident_issue refuses what a cluster cannot draft", () => {
  it("a Camunda 7 incident's id, before any runtime is built", async () => {
    const { built } = cluster()
    expect(await refusalOf(built, "inc-1")).toBe(
      '[INVALID_SELECTION] incidentId "inc-1" is no incident on engine "c8": it takes an ' +
        "incident's numeric key, the id of an incident's row. engine_get_screen with screen " +
        "incidents lists the open ones.",
    )
    expect(built).not.toHaveBeenCalled()
  })

  it("a key the cluster knows no incident by", async () => {
    const { reads, built } = cluster()
    expect(await refusalOf(built, "9999999")).toBe(
      '[UNKNOWN_INCIDENT] Incident "9999999" is not on engine "c8": the cluster knows no ' +
        "incident with this key. engine_get_screen with screen incidents lists the open ones.",
    )
    expect(reads.searchInstances).not.toHaveBeenCalled()
  })

  it("an incident the cluster lists no open one by, whose text it still gives, each reason named", async () => {
    const { reads, built } = cluster({ getIncident: () => Promise.resolve(undefined) })
    expect(await refusalOf(built, INCIDENT.id)).toBe(
      '[INCIDENT_NOT_OPEN] Incident "9000001" on engine "c8" is none the cluster lists open: it ' +
        "is resolved, not yet open, or of a version the cluster no longer answers, so no ticket " +
        "is drafted for it. engine_get_screen with screen incidents lists the open ones.",
    )
    expect(reads.getIncidentDetails.mock.calls).toEqual([[INCIDENT.id]])
    expect(reads.searchInstances).not.toHaveBeenCalled()
  })

  it("a failed read, by the contract's failure", async () => {
    const { built } = cluster({
      getIncident: () => Promise.reject(new RuntimeError("unreachable", "connect ECONNREFUSED")),
    })
    expect(await refusalOf(built, INCIDENT.id)).toBe("[unreachable] connect ECONNREFUSED")
  })
})

describe("the prompt draft_incident_ticket on a server of clusters alone", () => {
  it("registers beside the tool it drafts through, and names no dialect", async () => {
    const { prompts } = clusterServer(cluster().built)
    expect([...prompts.keys()]).toEqual(["draft_incident_ticket"])
    const prompt = prompts.get("draft_incident_ticket")
    const result = await prompt?.call({ incidentId: INCIDENT.id })
    const [message] = result?.messages ?? []
    const text = message?.content.text ?? ""
    expect(text).toContain("You will draft a ticket for engine incident `9000001`.")
    expect(text).toContain('`engine_format_incident_issue` tool with `incidentId="9000001"`')
    expect(text).not.toMatch(/Camunda|CIB seven/)
  })
})

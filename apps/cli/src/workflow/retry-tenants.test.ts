import { describe, expect, it } from "vitest"
import { depsOf } from "../../test/support/engine-port.js"
import { fakeServer, json, noContent } from "../../test/support/fake-fetch.js"
import { retry, type RetryOptions } from "./retry.js"

/**
 * `pulse retry --process-definition-key` of one process, a key in one tenant (W2-6 of #689): with
 * `--tenant-id` the incidents of the key's versions in that tenant, with `--without-tenant-id` those
 * of its versions without one, each version's incidents read by its id (`GET /incident` takes no
 * `withoutTenantId`), so the triage's step retries exactly the group it found and never another
 * tenant's incidents of the key; the dry run names the tenant it narrows to.
 */

const BY_KEY: RetryOptions = {
  selection: { processDefinitionKey: "label", latest: false },
  incidentIds: [],
  filter: { activityId: "render" },
  retries: 1,
  executeNow: false,
  variablesShown: false,
  dryRun: false,
}

/** The incident of the label's version `definitionId`, its tenant's. */
function incident(id: string, definitionId: string, tenantId: string | null) {
  return {
    id,
    rootCauseIncidentId: id,
    incidentType: "failedJob",
    configuration: `job-${id}`,
    activityId: "render",
    processInstanceId: `pi-${id}`,
    processDefinitionId: definitionId,
    tenantId,
    incidentTimestamp: "2026-01-01T00:00:01.000+0000",
  }
}

/** The label's versions: two in pulse-north, one without a tenant, one in pulse-south. */
const VERSIONS = [
  { id: "north1", key: "label", tenantId: "pulse-north" },
  { id: "north2", key: "label", tenantId: "pulse-north" },
  { id: "none1", key: "label", tenantId: null },
  { id: "south1", key: "label", tenantId: "pulse-south" },
]

/** An incident on each version of the label; only the versions a query names answer. */
function labelEngine() {
  return fakeServer()
    .on("GET", "/process-definition", (request) => {
      const tenant = request.query.get("tenantIdIn")
      const without = request.query.get("withoutTenantId") === "true"
      return json(
        VERSIONS.filter(({ tenantId }) => (without ? tenantId === null : tenantId === tenant)),
      )
    })
    .on("GET", "/incident", (request) => {
      const version = VERSIONS.find(({ id }) => id === request.query.get("processDefinitionId"))
      return json(
        version === undefined ? [] : [incident(`i-${version.id}`, version.id, version.tenantId)],
      )
    })
    .on("PUT", "/job/job-i-north1/retries", noContent())
    .on("PUT", "/job/job-i-north2/retries", noContent())
    .on("PUT", "/job/job-i-none1/retries", noContent())
}

describe("retry of a key's process in one tenant", () => {
  it("retries the incidents of the key's versions in the tenant alone, each version read by its id", async () => {
    const server = labelEngine()

    const result = await retry(depsOf(server.fetch), { ...BY_KEY, tenantId: "pulse-north" })

    expect(result).toMatchObject({
      kind: "view",
      view: {
        retried: 2,
        incidents: [
          expect.objectContaining({ incidentId: "i-north1", result: "retried" }),
          expect.objectContaining({ incidentId: "i-north2", result: "retried" }),
        ],
      },
    })
    const reads = server.requests.filter(({ method }) => method === "GET")
    expect(reads.map(({ path, query }) => [path, ...query.entries()].join(" "))).toEqual([
      expect.stringMatching(/^\/process-definition key,label tenantIdIn,pulse-north /),
      expect.stringMatching(/^\/incident processDefinitionId,north1 activityId,render /),
      expect.stringMatching(/^\/incident processDefinitionId,north2 activityId,render /),
    ])
    expect(reads.some(({ query }) => query.has("processDefinitionKeyIn"))).toBe(false)
  })

  it("retries the incidents of the key's versions without a tenant, none of a tenant's", async () => {
    const server = labelEngine()

    const result = await retry(depsOf(server.fetch), { ...BY_KEY, tenantId: null })

    expect(result).toMatchObject({
      view: { retried: 1, incidents: [expect.objectContaining({ incidentId: "i-none1" })] },
    })
    expect(server.requests[0]?.query.get("withoutTenantId")).toBe("true")
    expect(server.requests[0]?.query.has("tenantIdIn")).toBe(false)
  })

  it("names the tenant in the dry run's plan, and nothing where the retry spans the key", async () => {
    const north = await retry(depsOf(labelEngine().fetch), {
      ...BY_KEY,
      tenantId: "pulse-north",
      dryRun: true,
    })
    const none = await retry(depsOf(labelEngine().fetch), {
      ...BY_KEY,
      tenantId: null,
      dryRun: true,
    })

    expect(north).toMatchObject({
      kind: "dry-run",
      plan: { mode: "definition", tenantId: "pulse-north", incidents: 2, jobs: 2 },
    })
    expect(none).toMatchObject({
      kind: "dry-run",
      plan: { mode: "definition", withoutTenantId: true, incidents: 1, jobs: 1 },
    })
    expect(Object.keys((north as { plan: object }).plan)).toEqual([
      "mode",
      "tenantId",
      "incidents",
      "jobs",
      "externalTasks",
      "skipped",
    ])
  })

  it("fails as NOT_FOUND where the key has no version in the tenant, never retrying nothing", async () => {
    await expect(
      retry(depsOf(labelEngine().fetch), { ...BY_KEY, tenantId: "pulse-east" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "No version of label in tenant pulse-east",
      details: {
        hint: "List the versions and their tenants with: pulse process-definition list --key label",
      },
    })
    const empty = fakeServer().on("GET", "/process-definition", json([]))
    await expect(retry(depsOf(empty.fetch), { ...BY_KEY, tenantId: null })).rejects.toThrow(
      "No version of label without a tenant",
    )
  })

  it("refuses more than 1000 incidents over the versions of a tenant", async () => {
    const many = Array.from({ length: 1001 }, (_, index) =>
      incident(`m${String(index)}`, "north1", "pulse-north"),
    )
    const server = fakeServer()
      .on("GET", "/process-definition", json([VERSIONS[0]]))
      .on("GET", "/incident", (request) => {
        const first = Number(request.query.get("firstResult"))
        return json(many.slice(first, first + Number(request.query.get("maxResults"))))
      })

    await expect(
      retry(depsOf(server.fetch), { ...BY_KEY, tenantId: "pulse-north" }),
    ).rejects.toThrow(/^More than 1000 incidents/)
  })
})

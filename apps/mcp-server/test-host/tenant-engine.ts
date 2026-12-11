/**
 * The TENANT engine of test:web (`/tenants/engine-rest`): a CIB seven REST stand-in for the jobs of
 * a key deployed in more than one tenant (owner decision 2026-12-11), as the cockpit's process view
 * drills to them and the web app's address names them. "Print label" (`label`) is deployed without
 * a tenant and in `north`, one version each, its jobs at "Print label" the engine's alone: three in
 * no tenant (one without retries), two in north (one without retries). It answers the reads of the
 * cockpit's jobs as Camunda 7 does: the key's latest versions (one per tenant) and its versions by
 * their ids, each version's diagram, and the jobs and their counts by key, by tenant
 * (`tenantIdIn`, `withoutTenantId`) and without retries (`noRetriesLeft`), the list by retries,
 * then by id, paged by offset. Any other request is a 404 that names it.
 */

export const TENANT_PREFIX = "/tenants"

/** The key, its tenant, and the jobs of each tenant this engine holds. */
export const TENANT_KEY = "label"
export const TENANT = "north"
export const JOBS_IN = { none: 3, north: 2, every: 5 } as const

interface Reply {
  status: number
  body: unknown
}

type Filter = Readonly<Record<string, unknown>>

const ROOT = `${TENANT_PREFIX}/engine-rest`

const VERSIONS = [
  { id: "label:1:none", tenantId: null },
  { id: "label:1:north", tenantId: TENANT },
].map(({ id, tenantId }) => ({
  id,
  key: TENANT_KEY,
  name: "Print label",
  version: 1,
  tenantId,
  historyTimeToLive: 30,
  suspended: false,
}))

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_label" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="${TENANT_KEY}" name="Print label" isExecutable="true">
    <bpmn:serviceTask id="printLabel" name="Print label" />
  </bpmn:process>
</bpmn:definitions>`

/** The `n`th job at "Print label" of `version`, with `retries` left, failed with `message`. */
function jobOf(n: number, version: (typeof VERSIONS)[number], retries: number, message: string) {
  return {
    id: `job-${version.tenantId ?? "none"}-${String(n)}`,
    processInstanceId: `pi-${version.tenantId ?? "none"}-${String(n)}`,
    processDefinitionKey: TENANT_KEY,
    processDefinitionId: version.id,
    failedActivityId: "printLabel",
    retries,
    exceptionMessage: message,
    dueDate: null,
    suspended: false,
    priority: 0,
    createTime: "2026-12-01T08:00:00.000+0000",
    tenantId: version.tenantId,
  }
}

const [NONE, NORTH] = VERSIONS
const JOBS = [
  jobOf(1, NONE, 0, "Printer offline"),
  jobOf(2, NONE, 2, "Printer busy"),
  jobOf(3, NONE, 1, "Printer busy"),
  jobOf(1, NORTH, 0, "Label stock empty"),
  jobOf(2, NORTH, 3, "Label stock low"),
]

const ok = (body: unknown): Reply => ({ status: 200, body })

/** A filter's flag, sent as `true` in a body or as `"true"` in a query. */
const set = (value: unknown) => value === true || value === "true"

/** The tenants a filter names: a comma list in a query, a list in a body. */
function tenantsIn(value: unknown): readonly string[] | undefined {
  if (Array.isArray(value)) return value.map(String)
  return typeof value === "string" ? value.split(",") : undefined
}

/** Whether a row in the tenant `tenantId` (null: none) meets the filter's tenant. */
function inTenant(tenantId: string | null, filter: Filter): boolean {
  if (set(filter.withoutTenantId)) return tenantId === null
  const tenants = tenantsIn(filter.tenantIdIn)
  return tenants === undefined || (tenantId !== null && tenants.includes(tenantId))
}

/** The jobs a filter keeps, those without retries first, then by id, as the panel sorts them. */
function jobsOf(filter: Filter) {
  return JOBS.filter(
    (job) =>
      (!filter.processDefinitionKey || job.processDefinitionKey === filter.processDefinitionKey) &&
      inTenant(job.tenantId, filter) &&
      (!set(filter.noRetriesLeft) || job.retries === 0),
  ).sort((a, b) => a.retries - b.retries || a.id.localeCompare(b.id, "en"))
}

/** The versions a definitions read lists: by their ids or the key, the latest per tenant. */
function versionsOf(query: URLSearchParams) {
  const ids = query.get("processDefinitionIdIn")?.split(",")
  const key = query.get("key")
  const rows = VERSIONS.filter(
    (version) => (!ids || ids.includes(version.id)) && (!key || version.key === key),
  )
  return rows.slice(0, Number(query.get("maxResults") ?? rows.length))
}

/** The page of `rows` a query's offset names. */
function pageOf<T>(rows: readonly T[], query: URLSearchParams): T[] {
  const first = Number(query.get("firstResult") ?? 0)
  return rows.slice(first, first + Number(query.get("maxResults") ?? rows.length))
}

/** The answer of the engine at `path` (below its REST root) to a request, or null. */
function answerOf(method: string, path: string, url: URL, body: Filter): Reply | null {
  const query = url.searchParams
  if (method === "GET" && path === "/job/count") {
    return ok({ count: jobsOf(Object.fromEntries(query)).length })
  }
  if (method === "POST" && path === "/job") return ok(pageOf(jobsOf(body), query))
  if (method === "GET" && path === "/process-definition") return ok(versionsOf(query))
  const xml = /^\/process-definition\/([^/]+)\/xml$/.exec(path)
  const version = VERSIONS.find(({ id }) => id === decodeURIComponent(xml?.[1] ?? ""))
  return version ? ok({ id: version.id, bpmn20Xml: XML }) : null
}

/** The tenant engine's answer to a request under {@link TENANT_PREFIX}, or null for another. */
export function tenantRoute(method: string, url: URL, requestBody: unknown): Reply | null {
  if (!url.pathname.startsWith(`${ROOT}/`)) return null
  const path = url.pathname.slice(ROOT.length)
  const body = (requestBody ?? {}) as Filter
  return (
    answerOf(method, path, url, body) ?? {
      status: 404,
      body: { type: "InvalidRequestException", message: `tenant engine has no ${method} ${path}` },
    }
  )
}

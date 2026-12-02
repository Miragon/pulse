import type { FakeCamundaRest, RestRoute } from "./fake-transport.js"
import { page, pagedByCursor } from "./fake-transport.js"
import { ACTIVE_ONLY, detailWith, searchesOf } from "./instance-tree.js"
import { element, instance, variable } from "./rows.js"

export const LONG_HISTORY_LIMIT = { timeout: 15_000 }

export const WALK = '"sort":[{"field":"elementInstanceKey","order":"ASC"}]'
const NEWEST_FIRST = '"sort":[{"field":"startDate","order":"DESC"}'

const FIRST_START = Date.parse("2026-11-01T00:00:00.000Z")
const TIMER_XML =
  '<bpmn:intermediateCatchEvent id="Tick"><bpmn:timerEventDefinition /></bpmn:intermediateCatchEvent>'

export function startOf(index: number): string {
  return new Date(FIRST_START + index * 1000).toISOString()
}

export function pollKey(index: number): string {
  return String(100_001 + index)
}

export function poll(index: number) {
  return element(pollKey(index), "Poll", "SERVICE_TASK", {
    state: "COMPLETED",
    startDate: startOf(index + 1),
    endDate: startOf(index + 1),
  })
}

export function scoped(name: string, scopeKey: string) {
  return variable(name, '"x"', { scopeKey, processInstanceKey: "1" })
}

export function lookedUp(camunda: FakeCamundaRest): string[] {
  const prefix = "GET /element-instances/"
  return camunda.requests
    .filter((request) => request.route.startsWith(prefix))
    .map((request) => request.route.slice(prefix.length))
}

export function walksOf(camunda: FakeCamundaRest): number {
  return camunda.requests.filter((request) => request.body.includes(WALK)).length
}

export interface History {
  readonly variables?: readonly unknown[]
  readonly lookups?: readonly RestRoute[]
  readonly walk?: { readonly gone?: readonly string[]; readonly answer?: unknown }
  readonly fails?: boolean
}

export function historyOf(count: number, history: History = {}) {
  const review = element("100000", "Review", "USER_TASK", { startDate: startOf(0) })
  const polls = Array.from({ length: count - 2 }, (_, index) => poll(index))
  const tick = element(String(100_000 + count - 1), "Tick", "INTERMEDIATE_CATCH_EVENT", {
    startDate: startOf(count - 1),
  })
  const steps = [review, ...polls, tick]
  const gone = new Set(history.walk?.gone ?? [])
  const walked = steps.filter((step) => !gone.has(step.elementInstanceKey))
  const walk = (answer: unknown): RestRoute => ({
    route: "POST /element-instances/search",
    when: (body) => body.includes(WALK),
    answer,
  })
  return detailWith([
    { route: "GET /process-instances/1", answer: instance("1") },
    { route: "POST /process-instances/search", answer: page([]) },
    {
      route: "POST /element-instances/search",
      when: (body) => body.includes(ACTIVE_ONLY),
      answer: page([review, tick]),
    },
    ...(history.walk === undefined ? [] : [walk(history.walk.answer ?? pagedByCursor(walked))]),
    {
      route: "POST /element-instances/search",
      when: (body) => body.includes(NEWEST_FIRST),
      answer: pagedByCursor(steps.toReversed()),
    },
    { route: "POST /jobs/search", answer: page([]) },
    {
      route: "POST /user-tasks/search",
      answer: page([{ elementInstanceKey: "100000", assignee: "demo" }]),
    },
    { route: "POST /message-subscriptions/search", answer: page([]) },
    { route: "POST /incidents/search", answer: page([]) },
    {
      route: "POST /variables/search",
      answer: page(
        history.variables ?? [scoped("note", "100000"), scoped("attempt", tick.elementInstanceKey)],
      ),
    },
    ...(history.fails === true
      ? []
      : [{ route: "GET /process-definitions/100/xml", answer: TIMER_XML }]),
    ...(history.lookups ?? []),
  ])
}

export function historyLimitsOf(camunda: FakeCamundaRest): number[] {
  return searchesOf(camunda, "POST /element-instances/search")
    .filter((search) => !("state" in search.filter) && search.sort?.length === 2)
    .map((search) => search.page.limit)
}

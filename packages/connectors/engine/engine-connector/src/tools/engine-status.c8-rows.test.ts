/**
 * What the server keeps of a Camunda 8 cluster's `engine_status` once c8-core builds it (#841,
 * slice J1): c8-core answers whole lists and the scan's cut, and the server cuts the incident
 * groups and the processes to `MAX_STATUS_ROWS` each, names those cuts after the scan's, finds the
 * groups it lists (c8-core's `maxGroups`), words the critical finding in c7-core's threshold
 * sentence (`criticalIncidentsRule`), as Camunda 7's status does, and cuts a group's message by its
 * one cut of an engine's message (c8-core's `cutMessage`), the cockpit's cards' `truncateMessage`.
 */

import { describe, expect, it } from "vitest"
import {
  BpmnProcessId,
  type DefinitionSummary,
  ElementId,
  type Incident,
  PageCursor,
} from "@miragon/pulse-engine-core"
import { criticalIncidentsRule } from "@miragon/pulse-c7-core"
import { clusterIncident, worldRuntime } from "../data/cluster-incidents.test-support.js"
import { MAX_STATUS_ROWS } from "../lib/core-adapter/composites.js"
import { truncateMessage } from "../lib/mcp/failure-text.js"
import { ENGINE_STATUS } from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

/** Processes and causes past the rows the status lists. */
const PROCESSES = MAX_STATUS_ROWS + 2

/** Messages the cut shortens, flattens, keeps and leaves empty. */
const TEXTS = [
  `${"x".repeat(299)}   y   z`,
  "\n  Card declined\t ",
  "",
  "a".repeat(300),
  "Card declined\nfor order 7",
]

/** The `n`th newest incident, of process `n` modulo `PROCESSES` and its one cause. */
function incidentOf(n: number, message?: string): Incident {
  const base = clusterIncident(n)
  const process = `pulse-${String(n % PROCESSES).padStart(2, "0")}`
  return {
    ...base,
    definition: { ...base.definition, bpmnProcessId: BpmnProcessId(process) },
    elementId: ElementId(`task${n % PROCESSES}`),
    message: message ?? base.message,
  }
}

/** The cluster's processes, each with its share of `total` open incidents. */
function processesOf(total: number, [world]: readonly DefinitionSummary[]): DefinitionSummary[] {
  return Array.from({ length: PROCESSES }, (_, p) => ({
    ...world,
    latest: {
      ...world.latest,
      bpmnProcessId: BpmnProcessId(`pulse-${String(p).padStart(2, "0")}`),
    },
    running: 1,
    incidents: total / PROCESSES,
  }))
}

/** A cluster of `PROCESSES` processes and `total` open incidents among them. */
function clusterOf(total: number, messageOf: (n: number) => string | undefined = () => undefined) {
  const incidents = Array.from({ length: total }, (_, n) => incidentOf(n, messageOf(n)))
  return () =>
    worldRuntime({
      listDefinitions: () =>
        worldRuntime()
          .listDefinitions()
          .then((all) => processesOf(total, all)),
      searchIncidents: (filter, { limit, after }) => {
        const scoped = incidents.filter(
          ({ definition }) =>
            filter.bpmnProcessId === undefined || definition.bpmnProcessId === filter.bpmnProcessId,
        )
        const from = after === undefined ? 0 : Number(after)
        const to = Math.min(scoped.length, from + limit)
        const items = scoped.slice(from, to)
        return Promise.resolve(
          to < scoped.length ? { items, next: PageCursor(String(to)) } : { items },
        )
      },
    })
}

describe("engine_status's rows on a Camunda 8 cluster", () => {
  it("cuts c8-core's whole lists to ten rows each, named after the scan's cut, and finds the groups it lists", async () => {
    const status = await clusterServer(clusterOf(1500)).call(ENGINE_STATUS)

    expect(status.truncated).toEqual([
      "incidents: 1000 of 1500 loaded",
      `incident groups: ${MAX_STATUS_ROWS} of ${PROCESSES} shown`,
      `definitions: ${MAX_STATUS_ROWS} of ${PROCESSES} shown`,
    ])
    expect(status.incidents).toHaveLength(MAX_STATUS_ROWS)
    expect(status.definitions).toHaveLength(MAX_STATUS_ROWS)
    const findings = status.findings as { code: string; message: string }[]
    expect(findings.filter(({ code }) => code === "INCIDENTS")).toHaveLength(MAX_STATUS_ROWS)
    expect(findings[0]?.message).toMatch(
      new RegExp(
        `^1500 open root incidents, \\d+ of them JOB_NO_RETRIES at task\\d+: critical at ${criticalIncidentsRule({ criticalIncidents: 50, criticalClusterSize: 25 })}$`,
      ),
    )
    expect(Object.keys(status).slice(-3)).toEqual(["unread", "truncated", "statusRule"])
  })

  it("cuts a group's message by the server's one cut, as the cockpit's cards cut it", async () => {
    const textOf = (n: number) => TEXTS[n % TEXTS.length] ?? ""
    const status = await clusterServer(clusterOf(PROCESSES, textOf)).call(ENGINE_STATUS)

    const groups = status.incidents as { processDefinitionKey: string; message: string }[]
    expect(groups).toHaveLength(MAX_STATUS_ROWS)
    for (const { processDefinitionKey, message } of groups) {
      expect(message).toBe(truncateMessage(textOf(Number(processDefinitionKey.slice(-2)))) ?? "")
    }
    expect(groups.map(({ message }) => message)).toContainEqual(expect.stringMatching(/…$/))
  })

  it("names no cut where every list fits", async () => {
    const status = await clusterServer(clusterOf(PROCESSES)).call(ENGINE_STATUS, {
      processDefinitionKeyIn: ["pulse-00", "pulse-01"],
    })

    expect(status).not.toHaveProperty("truncated")
    expect(Object.keys(status).slice(0, 2)).toEqual(["engine", "status"])
    expect(status.engine).toEqual({
      id: "c8",
      version: "1.0.0",
      latencyMs: expect.any(Number) as unknown,
    })
    expect(Object.keys(status).slice(-2)).toEqual(["unread", "statusRule"])
  })
})

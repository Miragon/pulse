/**
 * The same numbers on every surface (D2): the cockpit's incidents on a Camunda 8 cluster (#767,
 * slice C2), which the web app's incidents page embeds, show what the model's incident list
 * (`engine_get_screen` `incidents`, the web app's incident screen's form) shows of the cluster over
 * the same reads. c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9 with its two open incidents, pulse-order's charge and pulse-label's label)
 * served on loopback and read over the server's own Camunda 8 wire at the recording's instant
 * (recorded-cluster.test-support.ts). The whole cluster's cards are the list's processes with their
 * open incidents and running instances, their sum the list's totals, each card's breakdown per
 * element and type the list's rows of its process, each element and type with its newest and, where
 * the card holds every incident, its first row's time, the newest of them the list's first; a
 * process's incidents are that process's card of the whole cluster's, its breakdown the model's
 * list of the process. Where the cluster stopped counting a process's incidents (`capped`), its
 * card and the total say at least as many, as the list's process and totals do, and the card counts
 * no activities from a part.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import type { IncidentListData } from "@miragon/pulse-screens"
import type { IncidentsDashboardData } from "../../view-models.js"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import { readIncidents } from "../../lib/core-adapter/c8-cockpit-reads.test-support.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

type Card = IncidentsDashboardData["processes"][number]
type Row = IncidentListData["rows"][number]

/** Each element and type of `rows`, with how many of them lie there, the most first. */
function breakdownOf(rows: readonly Row[]) {
  const counts = new Map<string, number>()
  for (const { elementId, type } of rows) {
    const key = `${elementId} ${type}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].sort((left, right) => right[1] - left[1])
}

/** A card's breakdown, as `breakdownOf` gives the list's. */
const breakdownShown = (card: Card) =>
  card.activities.map(
    ({ activityId, incidentType, scannedIncidentCount }) =>
      [`${activityId} ${incidentType}`, scannedIncidentCount] as const,
  )

/** The list's rows of `card`'s process. */
const rowsOf = (card: Card, rows: readonly Row[]) =>
  rows.filter(({ definition }) => definition.bpmnProcessId === card.processDefinitionKey)

/** A card, held to the list's rows of its process: its breakdown, counted only from a whole one. */
function holdCard(card: Card, rows: readonly Row[]) {
  const own = rowsOf(card, rows)
  expect(breakdownShown(card), card.processDefinitionKey).toEqual(breakdownOf(own))
  expect(card.scannedIncidentCount).toBe(own.length)
  expect(card.latestIncident).toBe(own[0]?.createdAt ?? null)
  const whole = card.incidentCountAtLeast !== true && own.length >= (card.incidentCount ?? 0)
  expect(card.affectedActivityCount).toBe(
    whole ? new Set(own.map(({ elementId }) => elementId)).size : null,
  )
  // Each element and type's newest row, and its first only where the card holds them all.
  for (const { activityId, incidentType, latestIncident, firstSeen } of card.activities) {
    const times = own
      .filter(({ elementId, type }) => elementId === activityId && type === incidentType)
      .map(({ createdAt }) => createdAt)
      .sort()
    expect([latestIncident, firstSeen], activityId).toEqual([times.at(-1), whole ? times[0] : null])
  }
}

/** The whole cluster's incidents, held to the model's incident list of it. */
async function holdWhole(read: ClusterRead) {
  const { dashboard, list } = await readIncidents(read, {})
  const { totals, processes, rows } = list
  expect([dashboard.totalCount, dashboard.totalCountAtLeast === true]).toEqual([
    totals?.incidents,
    totals?.incidentsAtLeast === true,
  ])
  expect(dashboard.processCount).toBe(totals?.processes)
  expect(
    dashboard.processes.map((card) => [
      card.processDefinitionKey,
      card.incidentCount,
      card.incidentCountAtLeast === true,
      card.runningInstances,
    ]),
  ).toEqual(
    (processes ?? []).map((row) => [
      row.bpmnProcessId,
      row.incidents,
      row.incidentsAtLeast === true,
      row.running,
    ]),
  )
  for (const card of dashboard.processes) holdCard(card, rows)
  expect(dashboard.latestIncident).toBe(rows[0]?.createdAt ?? null)
  return { dashboard, list }
}

describe("the cockpit's incidents on the recorded cluster: the model's incident list's numbers", () => {
  it("of the whole cluster: its cards, their sum and their breakdown", async () => {
    const { engine, read } = await bootRecordedCluster()
    const { dashboard } = await holdWhole(read)
    // The kit's world: two open incidents, one in each of two processes.
    expect([dashboard.totalCount, dashboard.processCount, dashboard.affectedActivityCount]).toEqual(
      [2, 2, 2],
    )
    expect(dashboard).not.toHaveProperty("totalCountAtLeast")
    expect(engine.unanswered).toEqual([])
  })

  it("of pulse-order: its card of the whole cluster's, its breakdown the model's list of it", async () => {
    const { engine, read } = await bootRecordedCluster()
    const whole = await holdWhole(read)
    const { dashboard, list } = await readIncidents(read, { processDefinitionKey: "pulse-order" })
    const [card] = dashboard.processes
    expect(dashboard.processes).toHaveLength(1)
    expect(card).toEqual(
      whole.dashboard.processes.find((row) => row.processDefinitionKey === "pulse-order"),
    )
    expect(rowsOf(card, list.rows)).toEqual(list.rows)
    holdCard(card, list.rows)
    expect([dashboard.totalCount, dashboard.processCount]).toEqual([card.incidentCount, 1])
    expect(engine.unanswered).toEqual([])
  })
})

/** Whether `recorded` counts or lists pulse-order's open incidents. */
const ordersIncidents = (recorded: RecordedAnswer) =>
  recorded.path === "/v2/incidents/search" &&
  filterOf(recorded).processDefinitionId === "pulse-order"

describe("a lower bound on the recorded cluster: where the cluster stopped counting", () => {
  it("counts pulse-order's incidents at least as many on its card and the total, as the list does", async () => {
    const { engine, read } = await bootRecordedCluster(capped(ordersIncidents))
    const { dashboard } = await holdWhole(read)
    expect(dashboard.totalCountAtLeast).toBe(true)
    expect(
      dashboard.processes.find((card) => card.processDefinitionKey === "pulse-order"),
    ).toMatchObject({ incidentCount: 1, incidentCountAtLeast: true, affectedActivityCount: null })
    expect(dashboard.affectedActivityCount).toBeNull()
    expect(engine.unanswered).toEqual([])
  })
})

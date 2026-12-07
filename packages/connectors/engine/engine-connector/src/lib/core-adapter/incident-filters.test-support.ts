/**
 * The model's incident list beside the same list narrowed by each of its filters (#841, slice M5;
 * D2): the reads the recording scripts make, of a cluster (c8-cockpit-reads.test-support.ts into
 * `C8_STATUS_ENGINE`) and of Camunda 7's status world (status-screens.test-support.ts into
 * `C7_STATUS_SCREENS`), so each recording keeps the answers both need, that the numbers test makes
 * over those answers (data/screens/incident-list-data.filters.numbers.test.ts) and that both engine
 * suites make on their seeded world (screen-lists.test-support.ts). The whole engine's first page
 * is read first, without a filter; the filters come from its rows, each field of a row the engine
 * lists and a window of when they were raised around them (`incidentFiltersOf`), so the same rows
 * ask the same requests on every run; and each filtered page, read through `engine_get_screen` as
 * the model calls it, is the whole page's rows that hold its filter, in their order, and carries no
 * processes and no sum (`holdIncidentFilters`). A time is strictly after or before its bound, as
 * `engine_list_incidents` reads it, so a window bounded by a row's own time leaves that row out.
 * The whole list fits one page in every world it reads, so its rows are every incident a filter can
 * find.
 */

import type { IncidentListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import { ENGINE_GET_SCREEN } from "../../tool-names.js"
import { INCIDENT_LIST_FORM } from "../../tools/test-support/screen-forms.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

type Row = IncidentListData["rows"][number]

/** `engine_get_screen` on an engine: its decoded result for `args`. */
export type ScreenCall = (args: Record<string, unknown>) => Promise<ScreenFormData>

/** A type no incident of any world has, which both dialects take: a word of a cluster's. */
const NO_SUCH_TYPE = "IO_MAPPING_ERROR"

/** `engine_get_screen` through `read`, a tool's read as a recording makes it. */
export const screenCallOf =
  (read: ClusterRead): ScreenCall =>
  (args) =>
    read<ScreenFormData>(ENGINE_GET_SCREEN, args)

/** A filter of the model's incident list in the tool's names, and which rows of the whole it holds. */
interface IncidentFilterCase {
  readonly args: Readonly<Record<string, string>>
  readonly holds: (row: Row) => boolean
}

/** The whole engine's first page and each filter's page of it. */
export interface IncidentsFiltered {
  readonly whole: IncidentListData
  readonly filtered: readonly {
    readonly filter: IncidentFilterCase
    readonly page: IncidentListData
  }[]
}

const at = (row: Row) => Date.parse(row.createdAt)

/** `row`'s time one millisecond later, as ISO 8601: a bound that holds the row before it. */
const justAfter = (row: Row) => new Date(at(row) + 1).toISOString()

/** The process a row's version is of, in its tenant, as the tool takes it. */
function processOf({ definition }: Row): Record<string, string> {
  const { bpmnProcessId, tenantId } = definition
  return tenantId === undefined
    ? { processDefinitionKey: bpmnProcessId }
    : { processDefinitionKey: bpmnProcessId, tenantId }
}

/** Whether `row` is of the process `of`'s version is of, in the same tenant. */
const sameProcess = (row: Row, of: Row) =>
  row.definition.bpmnProcessId === of.definition.bpmnProcessId &&
  row.definition.tenantId === of.definition.tenantId

/**
 * The filters of the whole engine's rows, newest first: the newest's instance, the oldest's
 * element, the newest's type, a type no row has, the rows after the oldest's time and before the
 * newest's, and the newest's element, type and time in its process.
 */
function incidentFiltersOf(rows: readonly Row[]): IncidentFilterCase[] {
  const newest = rows[0]
  const oldest = rows.at(-1)
  if (newest === undefined || oldest === undefined) throw new Error("the list holds no incident")
  return [
    {
      args: { processInstanceId: newest.instanceId },
      holds: (row) => row.instanceId === newest.instanceId,
    },
    { args: { activityId: oldest.elementId }, holds: (row) => row.elementId === oldest.elementId },
    { args: { incidentType: newest.type }, holds: (row) => row.type === newest.type },
    { args: { incidentType: NO_SUCH_TYPE }, holds: (row) => row.type === NO_SUCH_TYPE },
    { args: { incidentTimestampAfter: oldest.createdAt }, holds: (row) => at(row) > at(oldest) },
    { args: { incidentTimestampBefore: newest.createdAt }, holds: (row) => at(row) < at(newest) },
    {
      args: {
        ...processOf(newest),
        activityId: newest.elementId,
        incidentType: newest.type,
        incidentTimestampBefore: justAfter(newest),
      },
      holds: (row) =>
        sameProcess(row, newest) &&
        row.elementId === newest.elementId &&
        row.type === newest.type &&
        at(row) <= at(newest),
    },
  ]
}

/** The model's incident list of `args` through `screen`, held to its JSON form. */
async function listOf(screen: ScreenCall, args: Record<string, string>): Promise<IncidentListData> {
  const result = await screen({ screen: "incidents", ...args })
  expect(result.screen).toBe("incidents")
  return INCIDENT_LIST_FORM.parse(result.data)
}

/** The whole engine's first page and each filter's of it, read one after the other. */
export async function readIncidentFilters(screen: ScreenCall): Promise<IncidentsFiltered> {
  const whole = await listOf(screen, {})
  const filtered = []
  for (const filter of incidentFiltersOf(whole.rows)) {
    filtered.push({ filter, page: await listOf(screen, filter.args) })
  }
  return { whole, filtered }
}

const idsOf = (rows: readonly Row[]) => rows.map(({ id }) => id)

/**
 * Each filter's page, held to the whole page's rows that hold its filter, in their order, without
 * processes, a sum or a next page; and the filters narrow, some of them to fewer rows than the
 * whole but more than none, one of them to none.
 */
export function holdIncidentFilters({ whole, filtered }: IncidentsFiltered): void {
  expect(whole.next).toBeNull()
  expect(whole.rows.length).toBeGreaterThan(1)
  for (const { filter, page } of filtered) {
    const expected = whole.rows.filter((row) => filter.holds(row))
    expect(idsOf(page.rows), JSON.stringify(filter.args)).toEqual(idsOf(expected))
    expect(page.rows, JSON.stringify(filter.args)).toEqual(expected)
    expect([page.processes, page.totals, page.next]).toEqual([null, null, null])
  }
  const sizes = filtered.map(({ page }) => page.rows.length)
  expect(sizes.some((size) => size > 0 && size < whole.rows.length)).toBe(true)
  expect(sizes).toContain(0)
}

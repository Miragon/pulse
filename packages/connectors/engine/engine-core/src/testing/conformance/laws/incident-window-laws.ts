import { BpmnProcessId } from "../../../model/ids.js"
import type { IncidentFilter } from "../../../model/queries.js"
import type { Incident } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import type { ConformanceHarness } from "../harness.js"
import { WindowInstants, type WindowBounds } from "./window-instants.js"
import { WORLD_PROCESS } from "../world/world.js"

const PAGE = { limit: 50 } as const

type Expectation = readonly [IncidentFilter, readonly Incident[]]

class IncidentWindows {
  static scopesOfEveryField(harness: ConformanceHarness): readonly IncidentFilter[] {
    return [
      {},
      { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.order) },
      { definitionId: harness.world.definitionIds["order@1"] },
      { instanceId: harness.world.instanceIds["ORD-1002"] },
    ]
  }

  static within({ after, before }: WindowBounds): IncidentFilter {
    return {
      ...(after === undefined ? {} : { createdAfter: after }),
      ...(before === undefined ? {} : { createdBefore: before }),
    }
  }

  static async search(harness: ConformanceHarness, filter: IncidentFilter): Promise<Incident[]> {
    return [...(await harness.runtime.searchIncidents(filter, PAGE)).items]
  }

  static async ensureAll(
    harness: ConformanceHarness,
    expectations: readonly Expectation[],
    law: string,
  ): Promise<void> {
    for (const [filter, expected] of expectations) {
      const found = await IncidentWindows.search(harness, filter)
      Ensure.sameSet(
        found.map((incident) => incident.id),
        expected.map((incident) => incident.id),
        `${law} (${JSON.stringify(filter)})`,
      )
    }
  }
}

const incidentsRaisedWithin: ConformanceCase = {
  name: CASE.incidentsRaisedWithin,
  async run(harness) {
    for (const scope of IncidentWindows.scopesOfEveryField(harness)) {
      const incidents = await IncidentWindows.search(harness, scope)
      const raised = WindowInstants.of(
        incidents.map((incident) => incident.createdAt),
        this.name,
        "incident",
      )
      const from = WindowInstants.earlier(raised.first)
      const until = WindowInstants.later(raised.last)
      await IncidentWindows.ensureAll(
        harness,
        [
          [{ ...scope, ...IncidentWindows.within({ after: from, before: until }) }, incidents],
          [{ ...scope, ...IncidentWindows.within({ before: from }) }, []],
          [{ ...scope, ...IncidentWindows.within({ after: until }) }, []],
        ],
        this.name,
      )
    }
  },
}

const incidentsWindowBounds: ConformanceCase = {
  name: CASE.incidentsWindowBounds,
  async run(harness) {
    const incidents = await IncidentWindows.search(harness, {})
    const { each } = WindowInstants.of(
      incidents.map((incident) => incident.createdAt),
      this.name,
      "incident",
    )
    const expectations = each.flatMap((instant) =>
      WindowInstants.boundsAt(instant).map((bounds): Expectation => [
        IncidentWindows.within(bounds),
        incidents.filter((incident) =>
          WindowInstants.holds(incident.createdAt, bounds.after, bounds.before),
        ),
      ]),
    )
    await IncidentWindows.ensureAll(harness, expectations, this.name)
  },
}

export const INCIDENT_WINDOW_LAWS: readonly ConformanceCase[] = [
  incidentsRaisedWithin,
  incidentsWindowBounds,
]

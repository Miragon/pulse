import type { IncidentFilter } from "../../../model/queries.js"
import type { Incident } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import type { ConformanceHarness } from "../harness.js"
import {
  CALL,
  CHARGE,
  IncidentScopes,
  NO_SUCH_TYPE,
  ORDER,
  A_CLUSTER_WORD_NO_INCIDENT_HAS,
} from "./incident-scopes.js"
import { WindowInstants, type WindowBounds, type WorldInstants } from "./window-instants.js"

const PAGE = { limit: 50 } as const

type Expectation = readonly [IncidentFilter, readonly Incident[]]

class IncidentWindows {
  static scopesOfEveryField(harness: ConformanceHarness, type: string): readonly IncidentFilter[] {
    return [
      {},
      { bpmnProcessId: ORDER },
      { definitionId: harness.world.definitionIds["order@1"] },
      { instanceId: harness.world.instanceIds["ORD-1002"] },
      { elementId: CHARGE },
      { elementId: CALL },
      { type },
      { type: NO_SUCH_TYPE },
      { type: A_CLUSTER_WORD_NO_INCIDENT_HAS },
    ]
  }

  static around(raised: WorldInstants): IncidentFilter {
    return IncidentWindows.within({
      after: WindowInstants.earlier(raised.first),
      before: WindowInstants.later(raised.last),
    })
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
    const type = await IncidentScopes.typeOfTheWorld(harness, this.name)
    const every = await IncidentWindows.search(harness, {})
    const all = WindowInstants.of(
      every.map(({ createdAt }) => createdAt),
      this.name,
      "incident",
    )
    for (const scope of IncidentWindows.scopesOfEveryField(harness, type)) {
      const incidents = await IncidentWindows.search(harness, scope)
      const expectations: Expectation[] = [
        [{ ...scope, ...IncidentWindows.around(all) }, incidents],
      ]
      if (incidents.length > 0) {
        const raised = WindowInstants.of(
          incidents.map((incident) => incident.createdAt),
          this.name,
          "incident",
        )
        const from = WindowInstants.earlier(raised.first)
        const until = WindowInstants.later(raised.last)
        expectations.push(
          [{ ...scope, ...IncidentWindows.around(raised) }, incidents],
          [{ ...scope, ...IncidentWindows.within({ before: from }) }, []],
          [{ ...scope, ...IncidentWindows.within({ after: until }) }, []],
        )
      }
      await IncidentWindows.ensureAll(harness, expectations, this.name)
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

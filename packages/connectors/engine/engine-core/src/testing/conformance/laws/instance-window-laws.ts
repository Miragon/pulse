import { BpmnProcessId, ElementId, type IsoTimestamp } from "../../../model/ids.js"
import type { InstanceFilter } from "../../../model/queries.js"
import type { InstanceSummary } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import type { ConformanceHarness } from "../harness.js"
import { Conditions } from "./conditions.js"
import { InstanceReads } from "./instance-reads.js"
import { WindowInstants, type WindowBounds } from "./window-instants.js"
import { WORLD_ELEMENT, WORLD_PROCESS } from "../world/world.js"

const ORDER = BpmnProcessId(WORLD_PROCESS.order)

interface Moment {
  readonly of: (instance: InstanceSummary) => IsoTimestamp | undefined
  readonly within: (bounds: WindowBounds) => InstanceFilter
}

const START: Moment = {
  of: (instance) => instance.startedAt,
  within: ({ after, before }) => ({
    ...(after === undefined ? {} : { startedAfter: after }),
    ...(before === undefined ? {} : { startedBefore: before }),
  }),
}

const END: Moment = {
  of: (instance) => instance.endedAt,
  within: ({ after, before }) => ({
    ...(after === undefined ? {} : { endedAfter: after }),
    ...(before === undefined ? {} : { endedBefore: before }),
  }),
}

type Expectation = readonly [InstanceFilter, readonly InstanceSummary[]]

class InstanceWindows {
  static scopesOfEveryField(harness: ConformanceHarness): readonly InstanceFilter[] {
    const { definitionIds, instanceIds } = harness.world
    return [
      { bpmnProcessId: ORDER },
      { bpmnProcessId: ORDER, lifecycle: "running", withIncident: true },
      { bpmnProcessId: ORDER, withIncident: false },
      { definitionId: definitionIds["order@1"], lifecycle: "running" },
      { bpmnProcessId: ORDER, activeElementId: ElementId(WORLD_ELEMENT.chargePayment) },
      { bpmnProcessId: ORDER, businessKey: "ORD-1001" },
      { bpmnProcessId: ORDER, instanceIds: [instanceIds["ORD-1001"], instanceIds["ORD-1003"]] },
      { bpmnProcessId: ORDER, variables: [Conditions.equals("route", "review")] },
    ]
  }

  static async ensureScopesEnded(
    harness: ConformanceHarness,
    around: InstanceFilter,
    law: string,
  ): Promise<void> {
    for (const scope of InstanceWindows.scopesOfEveryField(harness)) {
      const inScope = await InstanceReads.search(harness, scope)
      const ended = inScope.filter((instance) => instance.endedAt !== undefined)
      await InstanceWindows.ensureFinds(harness, { ...scope, ...around }, ended, law)
    }
  }

  static async ensureAll(
    harness: ConformanceHarness,
    expectations: readonly Expectation[],
    law: string,
  ): Promise<void> {
    for (const [filter, expected] of expectations) {
      await InstanceWindows.ensureFinds(harness, filter, expected, law)
    }
  }

  static async ensureBounds(
    harness: ConformanceHarness,
    instances: readonly InstanceSummary[],
    moment: Moment,
    law: string,
  ): Promise<void> {
    const { each } = WindowInstants.of(instances.map(moment.of), law, "instance")
    const expectations = each.flatMap((instant) =>
      WindowInstants.boundsAt(instant).map((bounds): Expectation => [
        { bpmnProcessId: ORDER, ...moment.within(bounds) },
        instances.filter((instance) =>
          WindowInstants.holds(moment.of(instance), bounds.after, bounds.before),
        ),
      ]),
    )
    await InstanceWindows.ensureAll(harness, expectations, law)
  }

  private static async ensureFinds(
    harness: ConformanceHarness,
    filter: InstanceFilter,
    expected: readonly InstanceSummary[],
    law: string,
  ): Promise<void> {
    const [found, counted] = await Promise.all([
      InstanceReads.search(harness, filter),
      harness.runtime.countInstances(filter),
    ])
    const read = `${law} (${JSON.stringify(filter)})`
    Ensure.sameSet(
      found.map((instance) => instance.id),
      expected.map((instance) => instance.id),
      read,
    )
    Ensure.that(
      counted.count === expected.length && counted.atLeast === undefined,
      read,
      `counted ${Ensure.describe(counted)}, the window holds ${expected.length}`,
    )
  }
}

const instancesStartedWithin: ConformanceCase = {
  name: CASE.instancesStartedWithin,
  async run(harness) {
    for (const scope of InstanceWindows.scopesOfEveryField(harness)) {
      const instances = await InstanceReads.search(harness, scope)
      const starts = WindowInstants.of(instances.map(START.of), this.name, "instance")
      const from = WindowInstants.earlier(starts.first)
      const until = WindowInstants.later(starts.last)
      await InstanceWindows.ensureAll(
        harness,
        [
          [{ ...scope, ...START.within({ after: from, before: until }) }, instances],
          [{ ...scope, ...START.within({ before: from }) }, []],
          [{ ...scope, ...START.within({ after: until }) }, []],
        ],
        this.name,
      )
    }
  },
}

const instancesWindowBounds: ConformanceCase = {
  name: CASE.instancesWindowBounds,
  async run(harness) {
    const instances = await InstanceReads.search(harness, { bpmnProcessId: ORDER })
    await InstanceWindows.ensureBounds(harness, instances, START, this.name)
  },
}

const instancesEndedWithin: ConformanceCase = {
  name: CASE.instancesEndedWithin,
  async run(harness) {
    const instances = await InstanceReads.search(harness, { bpmnProcessId: ORDER })
    const ended = await InstanceReads.search(harness, { bpmnProcessId: ORDER, lifecycle: "ended" })
    const starts = WindowInstants.of(instances.map(START.of), this.name, "instance")
    const ends = WindowInstants.of(ended.map(END.of), this.name, "ended instance")
    const from = WindowInstants.earlier(starts.first)
    const until = WindowInstants.later(ends.last)
    const around = END.within({ after: from, before: until })
    await InstanceWindows.ensureAll(
      harness,
      [
        [{ bpmnProcessId: ORDER, ...END.within({ after: from }) }, ended],
        [{ bpmnProcessId: ORDER, ...END.within({ before: until }) }, ended],
        [{ bpmnProcessId: ORDER, lifecycle: "ended", ...around }, ended],
        [{ bpmnProcessId: ORDER, lifecycle: "running", ...around }, []],
        [{ bpmnProcessId: ORDER, ...END.within({ before: from }) }, []],
        [{ bpmnProcessId: ORDER, ...END.within({ after: until }) }, []],
      ],
      this.name,
    )
    await InstanceWindows.ensureScopesEnded(harness, around, this.name)
    await InstanceWindows.ensureBounds(harness, ended, END, this.name)
  },
}

export const INSTANCE_WINDOW_LAWS: readonly ConformanceCase[] = [
  instancesStartedWithin,
  instancesWindowBounds,
  instancesEndedWithin,
]

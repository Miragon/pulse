import {
  ElementId,
  type InstanceId,
  type InstanceSummary,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { StateWords } from "../mapping/state-words.js"
import type { ReachedElements } from "../model/reached-elements.js"
import { ExportLag } from "./export-lag.js"
import { type FollowedAsk, FollowedInstance } from "./followed-instance.js"
import { KnownElements } from "./known-elements.js"
import type { InstanceLook, WatchCondition, WatchOutcome } from "./watch-outcome.js"

export interface InstanceWatchAsk {
  readonly instance: FollowedAsk
  readonly until: readonly WatchCondition[]
  readonly failOnIncident: boolean
}

export interface WatchReads extends Pick<
  ProcessRuntime,
  "searchInstances" | "getDiagramXml" | "getCalledProcesses"
> {
  getReachedElements(
    instanceId: InstanceId,
    elementIds: readonly ElementId[],
  ): Promise<ReachedElements>
}

const MAY_BE_LAG: ReadonlySet<WatchOutcome["kind"]> = new Set([
  "incident",
  "instance-missing",
  "selection-not-found",
])

export class InstanceWatch {
  static readonly LAG_MS = ExportLag.MS

  private readonly activities: readonly ElementId[]

  private readonly followed: FollowedInstance

  private readonly instanceShown: ExportLag

  private readonly outcomeShown: ExportLag

  private elementsChecked = false

  constructor(
    private readonly runtime: WatchReads,
    private readonly ask: InstanceWatchAsk,
    now: () => number,
  ) {
    this.activities = ask.until.flatMap((condition) =>
      condition.kind === "activity" ? [ElementId(condition.id)] : [],
    )
    this.followed = new FollowedInstance(runtime, ask.instance, now)
    this.instanceShown = new ExportLag(now)
    this.outcomeShown = new ExportLag(now)
  }

  async look(): Promise<InstanceLook> {
    const { instance, sure } = await this.followed.find()
    const outcome =
      instance.kind === "selected" ? await this.outcomeAt(instance.id, sure) : instance
    return { settled: this.isSettled(outcome) && sure, outcome }
  }

  private async outcomeAt(id: InstanceId, sure: boolean): Promise<WatchOutcome> {
    const { items } = await this.runtime.searchInstances({ instanceIds: [id] }, { limit: 1 })
    const [instance] = items
    return instance === undefined
      ? { kind: "instance-missing", id }
      : this.outcomeOf(instance, sure)
  }

  private async outcomeOf(instance: InstanceSummary, sure: boolean): Promise<WatchOutcome> {
    const { id } = instance
    const shown = this.instanceShown.isOutlastedBy(id) && sure
    const reached =
      this.activities.length === 0
        ? undefined
        : await this.runtime.getReachedElements(id, this.activities)
    const until = this.ask.until.find((condition) =>
      InstanceWatch.holds(condition, instance, reached),
    )
    if (until !== undefined) {
      return { kind: "held", id, until }
    }
    const unknown = shown ? await this.unknownElements(instance, reached) : undefined
    return unknown ?? this.stateOf(instance, reached)
  }

  private stateOf(instance: InstanceSummary, reached: ReachedElements | undefined): WatchOutcome {
    const { id, state } = instance
    const truncated = reached?.truncated === true
    if (!StateWords.runs(state)) {
      return { kind: "ended", id, state: StateWords.of(state), truncated }
    }
    const until = this.ask.until.find(({ kind }) => kind === "incident")
    if (!instance.hasIncident || (until === undefined && !this.ask.failOnIncident)) {
      return { kind: "pending", id, truncated }
    }
    return until === undefined ? { kind: "incident", id } : { kind: "held", id, until }
  }

  private async unknownElements(
    { id, definition }: InstanceSummary,
    reached: ReachedElements | undefined,
  ): Promise<WatchOutcome | undefined> {
    if (reached === undefined || reached.truncated || this.elementsChecked) {
      return undefined
    }
    this.elementsChecked = true
    const known = await KnownElements.of(this.runtime, [definition, ...reached.called])
    if (known === undefined) {
      return undefined
    }
    const { bpmnProcessIds, elementIds } = known
    const unknown = this.activities.filter((activity) => !elementIds.has(activity))
    return unknown.length === 0
      ? undefined
      : { kind: "elements-unknown", id, unknown, elementIds: [...elementIds], bpmnProcessIds }
  }

  private isSettled(outcome: WatchOutcome): boolean {
    if (outcome.kind === "pending" || !this.mayBeLag(outcome)) {
      this.outcomeShown.clear()
      return outcome.kind !== "pending"
    }
    const id = "id" in outcome ? outcome.id : ""
    return this.outcomeShown.isOutlastedBy(`${outcome.kind} ${id}`)
  }

  private mayBeLag(outcome: WatchOutcome): boolean {
    if (outcome.kind === "held") {
      return outcome.until.kind === "incident"
    }
    return outcome.kind === "ended" ? this.activities.length > 0 : MAY_BE_LAG.has(outcome.kind)
  }

  private static holds(
    condition: WatchCondition,
    { state }: InstanceSummary,
    reached: ReachedElements | undefined,
  ): boolean {
    return condition.kind === "activity"
      ? reached?.elementIds.includes(ElementId(condition.id)) === true
      : condition.kind === "ended" && !StateWords.runs(state)
  }
}

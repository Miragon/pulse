import type { InstanceSummary, IsoTimestamp } from "@miragon/pulse-engine-core"
import { type InstanceStateWord, StateWords } from "../mapping/state-words.js"
import { Present } from "../rest/index.js"

export interface InstanceCandidate {
  readonly id: string
  readonly key: string
  readonly version: number
  readonly businessKey?: string
  readonly state: InstanceStateWord
  readonly startTime?: string
}

export class InstanceCandidates {
  static of(instances: readonly InstanceSummary[]): InstanceCandidate[] {
    return [...instances]
      .sort((left, right) => InstanceCandidates.runningThenNewest(left, right))
      .map((instance) => InstanceCandidates.candidateOf(instance))
  }

  static newestOf(instances: readonly InstanceSummary[]): InstanceSummary | undefined {
    const [newest] = [...instances].sort((left, right) =>
      InstanceCandidates.newestFirst(left, right),
    )
    return newest
  }

  private static candidateOf(instance: InstanceSummary): InstanceCandidate {
    return {
      id: instance.id,
      key: instance.definition.bpmnProcessId,
      version: instance.definition.version,
      ...Present.fields({ businessKey: instance.businessKey }),
      state: StateWords.of(instance.state),
      ...Present.fields({ startTime: instance.startedAt }),
    }
  }

  private static runningThenNewest(left: InstanceSummary, right: InstanceSummary): number {
    return (
      Number(StateWords.runs(right.state)) - Number(StateWords.runs(left.state)) ||
      InstanceCandidates.newestFirst(left, right)
    )
  }

  private static newestFirst(left: InstanceSummary, right: InstanceSummary): number {
    return InstanceCandidates.startOf(right.startedAt) - InstanceCandidates.startOf(left.startedAt)
  }

  private static startOf(startedAt: IsoTimestamp | undefined): number {
    return startedAt === undefined ? Number.NEGATIVE_INFINITY : Date.parse(startedAt)
  }
}

import type { CamundaTransport } from "../port/camunda-transport.js"
import type { CurrentCall } from "../port/current-call.js"
import {
  type DefinitionView,
  type ElementStatisticsView,
  type IncidentView,
  type InstanceView,
  type JobRowView,
  type ProcessStatisticsView,
  RestCamundaClient,
  type Rows,
  type SearchFilter,
  type SearchPage,
  type UserTaskRowView,
  type VersionStatisticsView,
  type Window,
} from "../rest/index.js"
import { CallCounts } from "./call-counts.js"
import type { SharedReads } from "./shared-reads.js"

interface Sent<Answer> {
  readonly answer: Answer
  readonly at: number
  readonly by: OneCallClient
}

interface OneCall {
  readonly builtIn: object | undefined
  readonly counts: CallCounts
}

export class OneCallClient extends RestCamundaClient {
  private oldest = Infinity

  constructor(
    private readonly transport: CamundaTransport,
    private readonly currentCall: CurrentCall,
    private readonly now: () => number = () => Date.now(),
    private readonly shared: OneCall = { builtIn: currentCall(), counts: new CallCounts() },
  ) {
    super(transport)
  }

  part(): OneCallClient {
    return new OneCallClient(this.transport, this.currentCall, this.now, this.shared)
  }

  sharedSince(): number {
    return this.oldest
  }

  override versionsOf(bpmnProcessId: string): Promise<readonly DefinitionView[]> {
    return this.readOnce(this.shared.counts.versions, bpmnProcessId, () =>
      super.versionsOf(bpmnProcessId),
    )
  }

  versionsRead(bpmnProcessId: string): Promise<readonly DefinitionView[]> | undefined {
    if (!this.readsInItsCall()) {
      return undefined
    }
    return this.shared.counts.versions
      .othersOf<Sent<readonly DefinitionView[]>>(bpmnProcessId, this)
      ?.then(({ answer }) => answer)
  }

  override processStatisticsRows(): Promise<Rows<ProcessStatisticsView>> {
    return this.readOnce(this.shared.counts.processes, undefined, () =>
      super.processStatisticsRows(),
    )
  }

  override versionStatistics(bpmnProcessId: string): Promise<readonly VersionStatisticsView[]> {
    return this.readOnce(this.shared.counts.byVersion, bpmnProcessId, () =>
      super.versionStatistics(bpmnProcessId),
    )
  }

  override elementStatistics(definitionKey: string): Promise<readonly ElementStatisticsView[]> {
    return this.readOnce(this.shared.counts.elements, definitionKey, () =>
      super.elementStatistics(definitionKey),
    )
  }

  override instances(filter: SearchFilter, window: Window): Promise<SearchPage<InstanceView>> {
    if (!OneCallClient.counted(window)) {
      return super.instances(filter, window)
    }
    return this.readOnce(this.shared.counts.instances, JSON.stringify(filter), () =>
      super.instances(filter, window),
    )
  }

  override incidents(filter: SearchFilter, window: Window): Promise<SearchPage<IncidentView>> {
    if (!OneCallClient.counted(window)) {
      return super.incidents(filter, window)
    }
    return this.readOnce(this.shared.counts.incidents, JSON.stringify(filter), () =>
      super.incidents(filter, window),
    )
  }

  override jobs(filter: SearchFilter, window: Window): Promise<SearchPage<JobRowView>> {
    if (!OneCallClient.counted(window)) {
      return super.jobs(filter, window)
    }
    return this.readOnce(this.shared.counts.jobs, JSON.stringify(filter), () =>
      super.jobs(filter, window),
    )
  }

  override openTasks(filter: SearchFilter, window: Window): Promise<SearchPage<UserTaskRowView>> {
    if (!OneCallClient.counted(window)) {
      return super.openTasks(filter, window)
    }
    return this.readOnce(this.shared.counts.tasks, JSON.stringify(filter), () =>
      super.openTasks(filter, window),
    )
  }

  private readOnce<Key, Answer>(
    counts: SharedReads<Key>,
    key: Key,
    read: () => Promise<Answer>,
  ): Promise<Answer> {
    if (!this.readsInItsCall()) {
      return read()
    }
    const sent = counts.read(key, async (): Promise<Sent<Answer>> => {
      const at = this.now()
      return { answer: await read(), at, by: this }
    })
    return sent.then(({ answer, at, by }) => {
      if (by !== this) {
        this.oldest = Math.min(this.oldest, at)
      }
      return answer
    })
  }

  private readsInItsCall(): boolean {
    const { builtIn } = this.shared
    return builtIn !== undefined && this.currentCall() === builtIn
  }

  private static counted(window: Window): boolean {
    return window.limit === 0
  }
}

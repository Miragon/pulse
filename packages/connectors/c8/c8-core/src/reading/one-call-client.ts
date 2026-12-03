import type { CamundaTransport } from "../port/camunda-transport.js"
import {
  type DefinitionView,
  type ElementStatisticsView,
  type IncidentView,
  type InstanceView,
  type ProcessStatisticsView,
  RestCamundaClient,
  type SearchFilter,
  type SearchPage,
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

export class OneCallClient extends RestCamundaClient {
  private oldest = Infinity

  constructor(
    private readonly transport: CamundaTransport,
    private readonly now: () => number = () => Date.now(),
    private readonly counts = new CallCounts(),
  ) {
    super(transport)
  }

  part(): OneCallClient {
    return new OneCallClient(this.transport, this.now, this.counts)
  }

  sharedSince(): number {
    return this.oldest
  }

  override versionsOf(bpmnProcessId: string): Promise<readonly DefinitionView[]> {
    return this.readOnce(this.counts.versions, bpmnProcessId, () => super.versionsOf(bpmnProcessId))
  }

  override processStatistics(): Promise<readonly ProcessStatisticsView[]> {
    return this.readOnce(this.counts.processes, undefined, () => super.processStatistics())
  }

  override versionStatistics(bpmnProcessId: string): Promise<readonly VersionStatisticsView[]> {
    return this.readOnce(this.counts.byVersion, bpmnProcessId, () =>
      super.versionStatistics(bpmnProcessId),
    )
  }

  override elementStatistics(definitionKey: string): Promise<readonly ElementStatisticsView[]> {
    return this.readOnce(this.counts.elements, definitionKey, () =>
      super.elementStatistics(definitionKey),
    )
  }

  override instances(filter: SearchFilter, window: Window): Promise<SearchPage<InstanceView>> {
    if (!OneCallClient.counted(window)) {
      return super.instances(filter, window)
    }
    return this.readOnce(this.counts.instances, JSON.stringify(filter), () =>
      super.instances(filter, window),
    )
  }

  override incidents(filter: SearchFilter, window: Window): Promise<SearchPage<IncidentView>> {
    if (!OneCallClient.counted(window)) {
      return super.incidents(filter, window)
    }
    return this.readOnce(this.counts.incidents, JSON.stringify(filter), () =>
      super.incidents(filter, window),
    )
  }

  private readOnce<Key, Answer>(
    counts: SharedReads<Key>,
    key: Key,
    read: () => Promise<Answer>,
  ): Promise<Answer> {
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

  private static counted(window: Window): boolean {
    return window.limit === 0
  }
}

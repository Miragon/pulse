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
import { SharedReads } from "./shared-reads.js"

export class OneCallClient extends RestCamundaClient {
  private readonly counts = new SharedReads()

  override versionsOf(bpmnProcessId: string): Promise<readonly DefinitionView[]> {
    return this.counts.read(OneCallClient.keyOf("versions", bpmnProcessId), () =>
      super.versionsOf(bpmnProcessId),
    )
  }

  override processStatistics(): Promise<readonly ProcessStatisticsView[]> {
    return this.counts.read(OneCallClient.keyOf("processes"), () => super.processStatistics())
  }

  override versionStatistics(bpmnProcessId: string): Promise<readonly VersionStatisticsView[]> {
    return this.counts.read(OneCallClient.keyOf("process", bpmnProcessId), () =>
      super.versionStatistics(bpmnProcessId),
    )
  }

  override elementStatistics(definitionKey: string): Promise<readonly ElementStatisticsView[]> {
    return this.counts.read(OneCallClient.keyOf("elements", definitionKey), () =>
      super.elementStatistics(definitionKey),
    )
  }

  override instances(filter: SearchFilter, window: Window): Promise<SearchPage<InstanceView>> {
    if (!OneCallClient.counted(window)) {
      return super.instances(filter, window)
    }
    return this.counts.read(OneCallClient.keyOf("instances", filter), () =>
      super.instances(filter, window),
    )
  }

  override incidents(filter: SearchFilter, window: Window): Promise<SearchPage<IncidentView>> {
    if (!OneCallClient.counted(window)) {
      return super.incidents(filter, window)
    }
    return this.counts.read(OneCallClient.keyOf("incidents", filter), () =>
      super.incidents(filter, window),
    )
  }

  private static counted(window: Window): boolean {
    return window.limit === 0
  }

  private static keyOf(read: string, asked?: unknown): string {
    return JSON.stringify([read, asked ?? null])
  }
}

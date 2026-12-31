import {
  BpmnProcessId,
  DefinitionId,
  type InstanceFilter,
  InstanceId,
  type InstanceState,
  type InstanceSummary,
  IsoTimestamp,
  type Page,
  PageCursor,
  type PageRequest,
} from "@miragon/pulse-engine-core"

export function instance(
  id: number,
  process: string,
  minute: number | undefined,
  more: { caller?: number; state?: InstanceState; key?: string } = {},
): InstanceSummary {
  return {
    id: InstanceId(String(id)),
    definition: {
      id: DefinitionId("1"),
      bpmnProcessId: BpmnProcessId(process),
      tenantId: null,
      version: 1,
    },
    state: more.state ?? "running",
    hasIncident: false,
    businessKey: more.key ?? "B-1",
    ...(minute === undefined
      ? {}
      : { startedAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8, minute)).toISOString()) }),
    ...(more.caller === undefined ? {} : { parentInstanceId: InstanceId(String(more.caller)) }),
  }
}

export function clusterOf(...instances: InstanceSummary[]) {
  const asked: (InstanceFilter & PageRequest)[] = []
  const matches = (filter: InstanceFilter, row: InstanceSummary) =>
    (filter.businessKey === undefined || filter.businessKey === row.businessKey) &&
    (filter.bpmnProcessId === undefined || filter.bpmnProcessId === row.definition.bpmnProcessId) &&
    (filter.lifecycle === undefined ||
      (filter.lifecycle === "running") ===
        (row.state === "running" || row.state === "suspended")) &&
    (filter.instanceIds === undefined || filter.instanceIds.includes(row.id))
  const searchInstances = (
    filter: InstanceFilter,
    page: PageRequest,
  ): Promise<Page<InstanceSummary>> => {
    asked.push({ ...filter, ...page })
    const found = instances
      .filter((row) => matches(filter, row))
      .sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)))
    const next = found.length > page.limit ? { next: PageCursor("more") } : {}
    return Promise.resolve({ items: found.slice(0, page.limit), ...next })
  }
  return { runtime: { searchInstances }, asked }
}

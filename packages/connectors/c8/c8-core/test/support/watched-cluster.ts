import {
  BpmnProcessId,
  type CalledProcess,
  DefinitionId,
  type DefinitionRef,
  ElementId,
  type InstanceFilter,
  type InstanceSummary,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import type { ReachedElements } from "../../src/model/reached-elements.js"
import type { InstanceWatchAsk, WatchReads } from "../../src/waiting/instance-watch.js"
import { InstanceWatch } from "../../src/waiting/instance-watch.js"
import { instance } from "./selection-cluster.js"

export const definition = (id: string, process: string): DefinitionRef => ({
  id: DefinitionId(id),
  bpmnProcessId: BpmnProcessId(process),
  tenantId: null,
  version: 1,
})

export const calls = (elementId: string, called?: DefinitionRef): CalledProcess => ({
  elementId: ElementId(elementId),
  bpmnProcessId: called?.bpmnProcessId ?? BpmnProcessId("unknown"),
  tenantId: null,
  ...(called === undefined ? {} : { definition: called }),
})

export const ORDER: InstanceSummary = {
  ...instance(10, "order", 0),
  definition: definition("1", "order"),
}

export interface Shown {
  readonly instances?: readonly InstanceSummary[]
  readonly reached?: readonly string[]
  readonly called?: readonly DefinitionRef[]
  readonly truncated?: boolean
}

export class WatchedCluster implements WatchReads {
  readonly asked: string[] = []

  readonly diagrams = new Map<string, string>()

  readonly calledProcesses = new Map<string, readonly CalledProcess[]>()

  at = 0

  constructor(private shown: Shown = { instances: [ORDER] }) {}

  show(shown: Shown): void {
    this.shown = { instances: [ORDER], ...shown }
  }

  watch(ask: Partial<InstanceWatchAsk>): InstanceWatch {
    const whole = { instance: { id: "10" }, until: [], failOnIncident: true, ...ask }
    return new InstanceWatch(this, whole, () => this.at)
  }

  searchInstances(filter: InstanceFilter, page: PageRequest) {
    this.asked.push(`instances ${JSON.stringify({ ...filter, ...page })}`)
    const { instances = [] } = this.shown
    const found = instances.filter(
      ({ id, businessKey, state }) =>
        filter.instanceIds?.includes(id) !== false &&
        (filter.businessKey === undefined || filter.businessKey === businessKey) &&
        (filter.lifecycle === undefined ||
          (filter.lifecycle === "running") === (state === "running")),
    )
    return Promise.resolve({ items: found.slice(0, page.limit) })
  }

  getReachedElements(id: string, elementIds: readonly ElementId[]): Promise<ReachedElements> {
    this.asked.push(`reached ${id} ${elementIds.join()}`)
    const { reached = [], called = [], truncated = false } = this.shown
    return Promise.resolve({
      elementIds: elementIds.filter((elementId) => reached.includes(elementId)),
      called,
      truncated,
    })
  }

  getDiagramXml(id: DefinitionId) {
    this.asked.push(`diagram ${id}`)
    return Promise.resolve(this.diagrams.get(id))
  }

  getCalledProcesses({ id }: { readonly id: DefinitionId }) {
    this.asked.push(`calls ${id}`)
    return Promise.resolve(this.calledProcesses.get(id) ?? [])
  }
}

import type { DefinitionRef, Incident, Page } from "@miragon/pulse-engine-core"

export interface ScannedIncident extends Pick<
  Incident,
  "id" | "instanceId" | "elementId" | "type" | "message" | "createdAt"
> {
  readonly definition: Pick<DefinitionRef, "id" | "bpmnProcessId" | "tenantId"> &
    Partial<Pick<DefinitionRef, "version" | "name">>
}

export interface GoneVersionIncident extends ScannedIncident {
  readonly definition: Pick<DefinitionRef, "id" | "bpmnProcessId" | "tenantId">
}

export interface ScannedPage extends Page<Incident> {
  readonly gone: readonly GoneVersionIncident[]
}

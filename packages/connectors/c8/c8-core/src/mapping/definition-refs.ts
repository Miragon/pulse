import { BpmnProcessId, DefinitionId, type DefinitionRef } from "@miragon/pulse-engine-core"
import { type DefinitionView, type InstanceView, Present } from "../rest/index.js"
import { Tenants } from "./tenants.js"

type RunningVersion = Pick<
  InstanceView,
  "definitionKey" | "bpmnProcessId" | "tenantId" | "version" | "definitionName"
>

export class DefinitionRefs {
  static of(definition: DefinitionView): DefinitionRef {
    return {
      id: DefinitionId(definition.key),
      bpmnProcessId: BpmnProcessId(definition.bpmnProcessId),
      tenantId: Tenants.of(definition.tenantId),
      version: definition.version,
      ...Present.fields({ name: definition.name }),
    }
  }

  static ofInstance(instance: RunningVersion): DefinitionRef {
    return {
      id: DefinitionId(instance.definitionKey),
      bpmnProcessId: BpmnProcessId(instance.bpmnProcessId),
      tenantId: Tenants.of(instance.tenantId),
      version: instance.version,
      ...Present.fields({ name: instance.definitionName }),
    }
  }
}

import type { DefinitionRef } from "@miragon/pulse-engine-core"
import type { CauseDefinitionData } from "../format/cause-list-data.js"
import type { DefinitionRefData } from "../format/instance-screen-data.js"
import type { CauseIncident } from "./cause-list-model.js"
import { Fields } from "./present.js"

export class DefinitionJson {
  static of(definition: DefinitionRef): DefinitionRefData
  static of(definition: CauseIncident["definition"]): CauseDefinitionData
  static of({
    id,
    bpmnProcessId,
    tenantId,
    version,
    name,
  }: CauseIncident["definition"]): CauseDefinitionData {
    return {
      id,
      bpmnProcessId,
      ...Fields.tenant(tenantId),
      ...Fields.present({ version, name }),
    }
  }
}

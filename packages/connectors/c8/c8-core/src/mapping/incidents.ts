import {
  BpmnProcessId,
  DefinitionId,
  type DefinitionRef,
  ElementId,
  type Incident,
  IncidentId,
  InstanceId,
  IsoTimestamp,
} from "@miragon/pulse-engine-core"
import type { GoneVersionIncident } from "../model/scanned-incidents.js"
import { type IncidentView, type JobView, Present } from "../rest/index.js"
import { IncidentTexts } from "./incident-texts.js"
import { Tenants } from "./tenants.js"

const OPEN = "ACTIVE"

export class Incidents {
  static isOpen(view: IncidentView): boolean {
    return view.state === OPEN
  }

  static ofGoneVersion(view: IncidentView): GoneVersionIncident {
    return {
      id: IncidentId(view.key),
      instanceId: InstanceId(view.instanceKey),
      definition: {
        id: DefinitionId(view.definitionKey),
        bpmnProcessId: BpmnProcessId(view.bpmnProcessId),
        tenantId: Tenants.of(view.tenantId),
      },
      elementId: ElementId(view.elementId),
      type: view.type,
      message: view.message,
      createdAt: IsoTimestamp(view.createdAt),
    }
  }

  static of(view: IncidentView, definition: DefinitionRef, job?: JobView): Incident {
    return {
      id: IncidentId(view.key),
      instanceId: InstanceId(view.instanceKey),
      definition,
      elementId: ElementId(view.elementId),
      type: view.type,
      message: view.message,
      createdAt: IsoTimestamp(view.createdAt),
      details: IncidentTexts.details(view.message),
      ...Present.fields({ retriesLeft: job?.retries }),
      ...Incidents.jobOf(view, job),
    }
  }

  private static jobOf(view: IncidentView, job: JobView | undefined): Pick<Incident, "job"> {
    return view.jobKey === undefined
      ? {}
      : { job: { id: view.jobKey, ...Present.fields({ type: job?.type }) } }
  }
}

import type { JsonObject } from "./json-object.js"
import { Present } from "./present.js"
import type {
  DefinitionView,
  ElementInstanceView,
  ElementStatisticsView,
  IncidentView,
  InstanceView,
  JobRowView,
  JobView,
  MessageSubscriptionView,
  ProcessStatisticsView,
  TopologyView,
  UserTaskRowView,
  UserTaskView,
  VariableView,
  VersionStatisticsView,
} from "./views.js"

const ASSIGNEE_HEADER = "io.camunda.zeebe:assignee"
const DUE_DATE_HEADER = "io.camunda.zeebe:dueDate"

export class CamundaViews {
  static topology(json: JsonObject): TopologyView {
    return { gatewayVersion: json.requiredString("gatewayVersion") }
  }

  static definition(json: JsonObject): DefinitionView {
    return {
      key: json.requiredString("processDefinitionKey"),
      bpmnProcessId: json.requiredString("processDefinitionId"),
      version: json.requiredNumber("version"),
      ...Present.fields({
        tenantId: json.optionalString("tenantId"),
        name: json.optionalString("name"),
        versionTag: json.optionalString("versionTag"),
        state: json.optionalString("state"),
      }),
    }
  }

  static processStatistics(json: JsonObject): ProcessStatisticsView {
    return {
      bpmnProcessId: json.requiredString("processDefinitionId"),
      withoutIncident: json.requiredNumber("activeInstancesWithoutIncidentCount"),
      withIncident: json.requiredNumber("activeInstancesWithIncidentCount"),
      ...Present.fields({ tenantId: json.optionalString("tenantId") }),
    }
  }

  static versionStatistics(json: JsonObject): VersionStatisticsView {
    return {
      key: json.requiredString("processDefinitionKey"),
      withoutIncident: json.requiredNumber("activeInstancesWithoutIncidentCount"),
      withIncident: json.requiredNumber("activeInstancesWithIncidentCount"),
      ...Present.fields({ tenantId: json.optionalString("tenantId") }),
    }
  }

  static elementStatistics(json: JsonObject): ElementStatisticsView {
    return {
      elementId: json.requiredString("elementId"),
      active: json.requiredNumber("active"),
      incidents: json.requiredNumber("incidents"),
    }
  }

  static instance(json: JsonObject): InstanceView {
    return {
      key: json.requiredString("processInstanceKey"),
      definitionKey: json.requiredString("processDefinitionKey"),
      bpmnProcessId: json.requiredString("processDefinitionId"),
      version: json.requiredNumber("processDefinitionVersion"),
      state: json.requiredString("state"),
      hasIncident: json.flag("hasIncident"),
      ...Present.fields({
        tenantId: json.optionalString("tenantId"),
        definitionName: json.optionalString("processDefinitionName"),
        startedAt: json.optionalString("startDate"),
        endedAt: json.optionalString("endDate"),
        parentKey: json.optionalString("parentProcessInstanceKey"),
        parentElementKey: json.optionalString("parentElementInstanceKey"),
        rootKey: json.optionalString("rootProcessInstanceKey"),
        businessId: json.optionalString("businessId"),
      }),
    }
  }

  static elementInstance(json: JsonObject): ElementInstanceView {
    return {
      key: json.requiredString("elementInstanceKey"),
      elementId: json.requiredString("elementId"),
      type: json.requiredString("type"),
      state: json.requiredString("state"),
      startedAt: json.requiredString("startDate"),
      ...Present.fields({
        name: json.optionalString("elementName"),
        endedAt: json.optionalString("endDate"),
        incidentKey: json.optionalString("incidentKey"),
      }),
    }
  }

  static job(json: JsonObject): JobView {
    return {
      key: json.requiredString("jobKey"),
      type: json.requiredString("type"),
      state: json.requiredString("state"),
      ...Present.fields({
        kind: json.optionalString("kind"),
        elementInstanceKey: json.optionalString("elementInstanceKey"),
        retries: json.optionalNumber("retries"),
        createdAt: json.optionalString("creationTime"),
        definitionKey: json.optionalString("processDefinitionKey"),
        bpmnProcessId: json.optionalString("processDefinitionId"),
        tenantId: json.optionalString("tenantId"),
        elementId: json.optionalString("elementId"),
        message: json.optionalString("errorMessage"),
        endedAt: json.optionalString("endTime"),
        ...CamundaViews.userTaskHeaders(json.optionalObject("customHeaders")),
      }),
    }
  }

  static jobRow(json: JsonObject): JobRowView {
    return {
      ...CamundaViews.job(json),
      instanceKey: json.requiredString("processInstanceKey"),
      retries: json.requiredNumber("retries"),
      failedWithRetriesLeft: json.flag("hasFailedWithRetriesLeft"),
    }
  }

  static userTask(json: JsonObject): UserTaskView {
    return {
      elementInstanceKey: json.requiredString("elementInstanceKey"),
      ...Present.fields({
        assignee: json.optionalString("assignee"),
        dueDate: json.optionalString("dueDate"),
        key: json.optionalString("userTaskKey"),
        elementId: json.optionalString("elementId"),
        name: json.optionalString("name"),
        instanceKey: json.optionalString("processInstanceKey"),
        definitionKey: json.optionalString("processDefinitionKey"),
        bpmnProcessId: json.optionalString("processDefinitionId"),
        version: json.optionalNumber("processDefinitionVersion"),
        definitionName: json.optionalString("processName"),
        tenantId: json.optionalString("tenantId"),
        createdAt: json.optionalString("creationDate"),
        followUpDate: json.optionalString("followUpDate"),
        priority: json.optionalNumber("priority"),
      }),
    }
  }

  static userTaskRow(json: JsonObject): UserTaskRowView {
    return {
      ...CamundaViews.userTask(json),
      key: json.requiredString("userTaskKey"),
      elementId: json.requiredString("elementId"),
      instanceKey: json.requiredString("processInstanceKey"),
      definitionKey: json.requiredString("processDefinitionKey"),
      bpmnProcessId: json.requiredString("processDefinitionId"),
      version: json.requiredNumber("processDefinitionVersion"),
      createdAt: json.requiredString("creationDate"),
    }
  }

  static messageSubscription(json: JsonObject): MessageSubscriptionView {
    return {
      elementInstanceKey: json.requiredString("elementInstanceKey"),
      elementId: json.requiredString("elementId"),
      ...Present.fields({
        messageName: json.optionalString("messageName"),
        correlationKey: json.optionalString("correlationKey"),
      }),
    }
  }

  static incident(json: JsonObject): IncidentView {
    return {
      key: json.requiredString("incidentKey"),
      instanceKey: json.requiredString("processInstanceKey"),
      definitionKey: json.requiredString("processDefinitionKey"),
      bpmnProcessId: json.requiredString("processDefinitionId"),
      elementId: json.requiredString("elementId"),
      type: json.requiredString("errorType"),
      message: json.optionalString("errorMessage") ?? "",
      createdAt: json.requiredString("creationTime"),
      state: json.requiredString("state"),
      ...Present.fields({
        elementInstanceKey: json.optionalString("elementInstanceKey"),
        jobKey: json.optionalString("jobKey"),
        tenantId: json.optionalString("tenantId"),
      }),
    }
  }

  static variable(json: JsonObject): VariableView {
    return {
      name: json.requiredString("name"),
      value: json.requiredString("value"),
      truncated: json.flag("isTruncated"),
      scopeKey: json.requiredString("scopeKey"),
      instanceKey: json.requiredString("processInstanceKey"),
    }
  }

  private static userTaskHeaders(
    headers: JsonObject | undefined,
  ): Readonly<Record<"assignee" | "dueDate", string | undefined>> {
    return {
      assignee: headers?.optionalString(ASSIGNEE_HEADER),
      dueDate: headers?.optionalString(DUE_DATE_HEADER),
    }
  }
}

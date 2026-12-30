import { readTaskVariables, type Client, type VariableMap } from "@miragon/pulse-c7-client"
import { getTask } from "@miragon/pulse-c7-client/sdk"
import type { TaskFormField, TaskFormSchema } from "../../view-models.js"
import { enrichment } from "../engine/floor.js"
import { extractEmbeddedFormFields } from "./bpmn-task-form.js"
import { fetchDefinitionXml } from "./definition-xml.js"

interface TaskMeta {
  taskDefinitionKey?: string | null
  processDefinitionId?: string | null
  /** The task's own form (embedded/external/`camunda-forms:`), if any. */
  formKey?: string | null
  /** A linked Camunda Form (`camunda:formRef`); the task then has no formKey. */
  camundaFormRef?: { key?: string | null } | null
}

export interface BuildTaskFormSchemaOptions {
  task?: TaskMeta | null
  /** `null` skips the BPMN fetch; `undefined` fetches on demand. */
  bpmnXml?: string | null
}

/** Task and BPMN lookups throw instead of reading as "no form", which would let a caller skip the form. */
export async function buildTaskFormSchema(
  client: Client,
  taskId: string,
  options: BuildTaskFormSchemaOptions = {},
): Promise<TaskFormSchema> {
  const taskMeta: TaskMeta = options.task ?? (await getTask({ client, path: { id: taskId } }))
  const bpmnXml =
    "bpmnXml" in options
      ? (options.bpmnXml ?? null)
      : await fetchBpmnXml(client, taskMeta.processDefinitionId ?? null)

  const fields = fieldsOf(taskMeta, bpmnXml)
  if (fields.length === 0) return { taskId, fields: [], ...ownFormOf(taskMeta) }

  // Optional: a failed read leaves the fields empty, and says so.
  const current = await enrichment(readTaskVariables(client, taskId))
  if (current === null) return { taskId, fields, valuesUnread: true }
  return { taskId, fields: fields.map((field) => filled(field, current)) }
}

function fieldsOf({ taskDefinitionKey }: TaskMeta, bpmnXml: string | null): TaskFormField[] {
  return bpmnXml && taskDefinitionKey ? extractEmbeddedFormFields(bpmnXml, taskDefinitionKey) : []
}

/** `field` with the current value of its variable, where the task has one. */
function filled(field: TaskFormField, current: VariableMap): TaskFormField {
  const variable = current[field.name]
  if (variable === undefined || field.defaultValue !== undefined) return field
  return { ...field, defaultValue: variable.value }
}

/** The engine validates neither form on submit, so empty fields must not read as "no form". */
function ownFormOf(task: TaskMeta): Pick<TaskFormSchema, "formKey" | "formRef"> {
  if (task.formKey) return { formKey: task.formKey }
  const formRef = task.camundaFormRef?.key
  return formRef ? { formRef } : {}
}

async function fetchBpmnXml(
  client: Client,
  processDefinitionId: string | null,
): Promise<string | null> {
  if (!processDefinitionId) return null
  return fetchDefinitionXml(client, processDefinitionId)
}

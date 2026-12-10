/**
 * The JSON forms of version 2 as strict schemas: the engine, process and instance screens, the
 * instance lists (a version's, the whole engine's, a process's), what the search finds, the
 * incident list, the job list and the task list, of @miragon/pulse-screens
 * (`ScreenFormat.JSON_VERSION`; a built board's is board-form.ts), every key each form names and
 * nothing else. Each schema's output is held to the form's type by the compiler, and the forms of
 * the conformance kit's fixed world and of each dialect's recordings to the schema in
 * screens.numbers.test.ts, so a tool's output that parses here is the form a page knows by its
 * version. A form that changes fails here first: a change a reader of the version before would
 * misread takes the next version (the packages' READMEs say which), and then this file describes
 * it.
 */

import { z } from "zod"
import type {
  EngineInstanceListData,
  EngineScreenData,
  FindScreenData,
  IncidentListData,
  InstanceListData,
  InstanceScreenData,
  JobListData,
  ProcessInstanceListData,
  ProcessScreenData,
  TaskListData,
} from "@miragon/pulse-screens"

export const count = z.number().int().min(0)
export const text = z.string()
export const id = z.string().min(1)

// The engine screen.

const engineInfo = z.strictObject({ product: text, version: text })

const processRow = z.strictObject({
  bpmnProcessId: id,
  tenantId: id.optional(),
  name: text.optional(),
  latestVersion: z.number().int().min(1),
  running: count,
  withIncident: count,
  incidents: count,
  incidentsAtLeast: z.literal(true).optional(),
})

export const ENGINE_SCREEN_FORM: z.ZodType<EngineScreenData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  info: engineInfo.nullable(),
  processes: z.array(processRow),
  totals: z.strictObject({ processes: count, running: count, withIncident: count }),
})

// What the process and the instance screen share.

export const definitionRef = z.strictObject({
  id,
  bpmnProcessId: id,
  tenantId: id.optional(),
  version: z.number().int().min(1),
  name: text.optional(),
})

export const instanceState = z.enum(["running", "suspended", "completed", "terminated"])

const calledInstance = z.strictObject({
  id,
  bpmnProcessId: id,
  state: instanceState,
  withIncident: z.boolean(),
})

const callLink = z.union([
  z.strictObject({
    elementId: id,
    kind: z.literal("instances"),
    instances: z.array(calledInstance),
  }),
  z.strictObject({ elementId: id, kind: z.literal("definition"), definition: definitionRef }),
  z.strictObject({ elementId: id, kind: z.literal("missing"), bpmnProcessId: id }),
])

// The process screen.

export const PROCESS_SCREEN_FORM: z.ZodType<ProcessScreenData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  bpmnProcessId: id,
  selected: definitionRef.nullable(),
  versions: z.array(
    z.strictObject({ definition: definitionRef, running: count, withIncident: count }),
  ),
  badges: z.array(
    z.strictObject({
      elementId: id,
      running: count,
      incidents: count,
      incidentsInCalledInstances: count.nullable(),
      undivided: z.literal(true).optional(),
      ownIncidentsAtLeast: count.optional(),
    }),
  ),
  calls: z.array(callLink),
  notices: z.array(
    z.strictObject({
      code: z.literal("olderVersionsRun"),
      running: count,
      withIncident: count,
      show: definitionRef,
    }),
  ),
  unread: z.array(z.enum(["diagram", "statistics", "calledProcesses"])),
})

// The instance screen.

const calledInstanceRef = z.strictObject({ instanceId: id, bpmnProcessId: id.optional() })

const headline = z.union([
  z.strictObject({
    code: z.literal("incident"),
    incidentId: id,
    elementId: id,
    since: text,
    suspended: z.boolean(),
  }),
  z.strictObject({
    code: z.literal("incidentInCalledInstance"),
    incidentId: id,
    elementId: id.nullable(),
    liesIn: calledInstanceRef,
    since: text,
    suspended: z.boolean(),
  }),
  z.strictObject({ code: z.literal("incidents"), count, suspended: z.boolean() }),
  z.strictObject({ code: z.literal("incidentsAtLeast"), count, suspended: z.boolean() }),
  z.strictObject({ code: z.literal("suspended") }),
  z.strictObject({ code: z.literal("ended"), state: z.enum(["completed", "terminated"]) }),
])

export const incidentJob = z.strictObject({ id, type: text.optional() })

const incidentCard = z.strictObject({
  rootIncident: z.strictObject({ id, instanceId: id, definition: definitionRef }),
  liesIn: calledInstanceRef.nullable(),
  elementId: id,
  type: text,
  message: text,
  createdAt: text,
  retriesLeft: count.optional(),
  job: incidentJob.optional(),
  text: z.enum(["stacktrace", "errorMessage"]).nullable(),
  rootCauseLine: text.nullable(),
  causeSource: z.enum(["stacktrace", "workerError", "errorMessage"]).nullable(),
})

const waitRow = z.strictObject({
  elementId: id,
  kind: z.enum([
    "userTask",
    "workerTask",
    "asyncContinuation",
    "timer",
    "message",
    "signal",
    "other",
  ]),
  elementName: text.optional(),
  since: text.optional(),
  dueAt: text.optional(),
  incidentId: id.optional(),
  assignee: text.optional(),
  taskId: id.optional(),
  createdAt: text.optional(),
  priority: z.number().int().optional(),
  taskType: text.optional(),
  retriesLeft: count.optional(),
  messageName: text.optional(),
  signalName: text.optional(),
  description: text.optional(),
  liesIn: calledInstanceRef.nullable(),
})

const pathRow = z.strictObject({
  elementId: id,
  elementName: text.optional(),
  startedAt: text,
  endedAt: text.optional(),
  state: z.enum(["active", "completed", "canceled"]),
  durationMs: count.optional(),
})

const variableRow = z.strictObject({
  name: text,
  valueJson: text,
  truncated: z.boolean(),
  scopeElementId: id.optional(),
  type: text.optional(),
  kind: z
    .enum(["string", "integer", "decimal", "boolean", "date", "json", "null", "opaque"])
    .optional(),
})

export const INSTANCE_SCREEN_FORM: z.ZodType<InstanceScreenData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  instance: z.strictObject({
    id,
    definition: definitionRef,
    state: instanceState,
    hasIncident: z.boolean(),
    businessKey: text.optional(),
    startedAt: text.optional(),
    endedAt: text.optional(),
  }),
  caller: z
    .strictObject({
      instanceId: id,
      found: z
        .strictObject({
          definition: definitionRef,
          state: instanceState,
          businessKey: text.optional(),
        })
        .nullable(),
    })
    .nullable(),
  headline: headline.nullable(),
  markers: z.array(
    z.strictObject({
      elementId: id,
      kind: z.enum(["completed", "waiting", "incident", "incidentInCalledInstance"]),
    }),
  ),
  calls: z.array(callLink),
  incidents: z.array(incidentCard),
  waits: z.array(waitRow),
  path: z.array(pathRow),
  variables: z.array(variableRow),
  truncated: z.boolean(),
  cut: z
    .array(z.enum(["path", "incidents", "waits", "variables"]))
    .min(1)
    .optional(),
  unread: z.array(z.enum(["diagram", "calledProcesses", "caller"])),
})

// The instance list: one version's (`definitionId`), or the whole engine's or a process's across its
// versions in its tenant (`process`, the tenant left out for none), whose rows each name their
// version (`definition`); a row of a list by business key another instance called is `called`,
// and the model's form names a gap in the engine's history (`historyGap`).

const scope = z.enum(["running", "withIncident", "ended", "all"])

const historyGap = z.strictObject({ running: count, counted: count })

const listedProcess = z.strictObject({ bpmnProcessId: id, tenantId: id.optional() })

const listRow = {
  id,
  state: instanceState,
  hasIncident: z.boolean(),
  businessKey: text.optional(),
  startedAt: text.optional(),
  called: z.literal(true).optional(),
}

const listed = {
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  next: id.nullable(),
  part: z.literal(true).optional(),
  counts: z
    .strictObject({
      running: count,
      withIncident: count,
      ended: count,
      all: count,
      atLeast: z.array(scope).min(1).optional(),
    })
    .nullable(),
  refusedVariableConditions: z.array(z.enum(["ordering", "date"])),
  historyGap: historyGap.optional(),
}

export const INSTANCE_LIST_FORM: z.ZodType<InstanceListData> = z.strictObject({
  ...listed,
  definitionId: id,
  rows: z.array(z.strictObject(listRow)),
})

const engineRows = z.array(z.strictObject({ ...listRow, definition: definitionRef }))

export const ENGINE_INSTANCE_LIST_FORM: z.ZodType<EngineInstanceListData> = z.strictObject({
  ...listed,
  rows: engineRows,
})

export const PROCESS_INSTANCE_LIST_FORM: z.ZodType<ProcessInstanceListData> = z.strictObject({
  ...listed,
  process: listedProcess,
  rows: engineRows,
})

// What the search finds.

export const FIND_FORM: z.ZodType<FindScreenData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  hits: z.array(
    z.strictObject({
      id,
      definition: definitionRef,
      state: instanceState,
      hasIncident: z.boolean(),
      businessKey: text.optional(),
      startedAt: text.optional(),
      endedAt: text.optional(),
      called: z.literal(true).optional(),
    }),
  ),
  cut: z.boolean(),
  historyGap: historyGap.nullable(),
  searchedRuntime: z.literal(true).optional(),
  runtimeHits: z.literal(true).optional(),
})

// The incident list: the whole engine's, with the processes that hold its incidents on its first
// page, one version's (`definitionId`) or a process's across its versions in its tenant
// (`process`), each row naming its version.

export const INCIDENT_LIST_FORM: z.ZodType<IncidentListData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  definitionId: id.optional(),
  process: listedProcess.optional(),
  processes: z.array(processRow).nullable(),
  totals: z
    .strictObject({
      processes: count,
      incidents: count,
      incidentsAtLeast: z.literal(true).optional(),
    })
    .nullable(),
  rows: z.array(
    z.strictObject({
      id,
      instanceId: id,
      definition: definitionRef,
      elementId: id,
      type: text,
      message: text,
      createdAt: z.iso.datetime({ offset: true }),
      retriesLeft: count.optional(),
      job: incidentJob.optional(),
    }),
  ),
  next: id.nullable(),
  part: z.literal(true).optional(),
})

// The job list: the whole engine's, a version's or a process's in its tenant (`scope`, the
// contract's filter), the listed segment and both counts on every page, each row naming what its
// engine names of its place (a Camunda 7 job outside any instance names none).

const jobSegment = z.enum(["all", "withoutRetries"])

export const JOB_LIST_FORM: z.ZodType<JobListData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  scope: z.strictObject({
    bpmnProcessId: id.optional(),
    tenantId: id.nullable().optional(),
    definitionId: id.optional(),
    instanceId: id.optional(),
    elementId: id.optional(),
  }),
  segment: jobSegment,
  counts: z.strictObject({
    all: count,
    withoutRetries: count,
    atLeast: z.array(jobSegment).min(1).optional(),
  }),
  rows: z.array(
    z.strictObject({
      id,
      instanceId: id.optional(),
      definition: definitionRef.optional(),
      elementId: id.optional(),
      retriesLeft: count,
      message: text.optional(),
      createdAt: z.iso.datetime({ offset: true }).optional(),
    }),
  ),
  next: id.nullable(),
  part: z.literal(true).optional(),
})

// The task list: the whole engine's, a version's, a process's in its tenant, an element's or an
// instance's (`scope`, the contract's filter), its count on every page, each row naming what its
// engine names of its place (a Camunda 7 task outside any instance names none).

export const TASK_LIST_FORM: z.ZodType<TaskListData> = z.strictObject({
  engine: id,
  asOf: z.iso.datetime({ offset: true }),
  scope: z.strictObject({
    bpmnProcessId: id.optional(),
    tenantId: id.nullable().optional(),
    definitionId: id.optional(),
    instanceId: id.optional(),
    elementId: id.optional(),
  }),
  totals: z.strictObject({ openTasks: count, openTasksAtLeast: z.literal(true).optional() }),
  rows: z.array(
    z.strictObject({
      id,
      instanceId: id.optional(),
      definition: definitionRef.optional(),
      elementId: id.optional(),
      elementName: text.optional(),
      assignee: text.optional(),
      createdAt: z.iso.datetime({ offset: true }),
      dueAt: z.iso.datetime({ offset: true }).optional(),
      followUpAt: z.iso.datetime({ offset: true }).optional(),
      priority: z.number().int().optional(),
    }),
  ),
  next: id.nullable(),
  part: z.literal(true).optional(),
})

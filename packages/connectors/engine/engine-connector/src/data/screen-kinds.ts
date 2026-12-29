/**
 * Each screen `engine_get_screen` returns, described once: what it takes and needs, in the names of
 * the tool's input (schemas/screens.ts), the page cursor its search hands out, and how it is read.
 * What follows from that is derived where a call is taken (`screenFormReader` of json-forms.ts), so
 * a new kind is its word in the schema, its form in `ScreenForms` and its entry here, over its
 * builder; the tests over every kind hold it then (screen-kinds.test.ts,
 * tools/screens.refusals.test.ts).
 *
 * No kind has numbers of its own: a screen the web app shows too is read by its feed's builder on
 * its feed's floors, so the model and a page show the same (invariant 6), and what only a page
 * reads beside the form (its link into the engine's web app, a card's cause in the cockpit) stays
 * out. The incident, job and task lists are the model's alone.
 */

import type {
  CauseListData,
  EngineScreenData,
  FindScreenData,
  IncidentListData,
  InstanceScreenData,
  JobListData,
  ProcessScreenData,
  TaskListData,
} from "@miragon/pulse-screens"
import type { z } from "zod"
import type { DialectArguments } from "../lib/engine/dialect-arguments.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import type { getScreenInput, ScreenKind } from "../schemas/index.js"
import { buildCauseListData } from "./screens/cause-list-data.js"
import { buildEngineScreenData } from "./screens/engine-screen-data.js"
import { buildFindData } from "./screens/find-data.js"
import { buildIncidentListData } from "./screens/incident-list-data.js"
import { buildInstanceListForm, type InstanceListFormData } from "./screens/instance-list-form.js"
import { buildInstanceScreenData } from "./screens/instance-screen-data.js"
import { buildJobListData } from "./screens/job-list-data.js"
import { buildProcessScreenData } from "./screens/process-screen-data.js"
import { buildTaskListData } from "./screens/task-list-data.js"

/** What a call gives the tool: a screen and the ids and filters of every screen. */
export type ScreenArgs = z.infer<typeof getScreenInput>

/** An id or a filter of the tool's input. */
export type ScreenParam = Exclude<keyof ScreenArgs, "screen">

/** The ids and filters of a call. */
export type ScreenParams = Pick<ScreenArgs, ScreenParam>

/** The JSON form of each screen. */
export interface ScreenForms {
  readonly engine: EngineScreenData
  readonly process: ProcessScreenData
  readonly instance: InstanceScreenData
  readonly instances: InstanceListFormData
  readonly find: FindScreenData
  readonly incidents: IncidentListData
  readonly jobs: JobListData
  readonly tasks: TaskListData
  readonly causes: CauseListData
}

/** What a screen that takes `Takes` is read by: those it needs given, and no other. */
type Asked<Takes extends ScreenParam, Needs extends Takes> = {
  readonly [P in Needs]: NonNullable<ScreenParams[P]>
} & { readonly [P in Exclude<Takes, Needs>]?: ScreenParams[P] }

/** A screen as its entry describes it. */
interface Described<Takes extends ScreenParam, Needs extends Takes, Form> {
  /** Every id and filter it takes. Any other is refused, as is a version's id beside a process's key. */
  readonly takes: readonly Takes[]
  /** Those it cannot be read without. */
  readonly needs?: readonly Needs[]
  /**
   * Whether the search of the engine's dialect hands out the page cursor `after`, for a list whose
   * builder does not check it itself (the causes', whose cursor every dialect shares).
   */
  readonly cursor?: (dialect: DialectArguments, after: string, asked: ScreenParams) => boolean
  /** What the refusal of an instance's id the engine's dialect cannot hold adds. */
  readonly foreignInstance?: string
  /** Its form on an engine. */
  readonly read: (engine: RuntimeEngine, asked: Asked<Takes, Needs>) => Promise<Form>
}

/** A screen as a call is taken by it, whichever it is. */
export type ScreenEntry<Form> = Omit<Described<ScreenParam, ScreenParam, Form>, "read"> & {
  readonly needs: readonly ScreenParam[]
  /** Its form on an engine, by arguments that give what it needs and name only what it takes. */
  readonly read: (engine: RuntimeEngine, asked: ScreenParams) => Promise<Form>
}

/**
 * The screen `described`. Its `read` can name only what the entry takes and finds what it needs
 * given; that a builder handed in as `read` heeds each filter, only the screen's own tests see.
 */
function screen<const Takes extends ScreenParam, Form, const Needs extends Takes = never>(
  described: Described<Takes, Needs, Form>,
): ScreenEntry<Form> {
  const { needs = [], read } = described
  return {
    ...described,
    needs,
    read: (engine, asked) => read(engine, asked as Asked<Takes, Needs>),
  }
}

/** `payload` without what only the web app reads beside the form. */
function formOf<T extends object, K extends keyof T>(payload: T, extras: readonly K[]): Omit<T, K> {
  const kept = Object.entries(payload).filter(
    ([key]) => !(extras as readonly PropertyKey[]).includes(key),
  )
  return Object.fromEntries(kept) as Omit<T, K>
}

/** What a list names its processes by: one version, or a process across its versions. */
const PROCESS = ["processDefinitionId", "processDefinitionKey", "tenantId"] as const

/** Where an instance is found whose id an engine's dialect cannot hold. */
const FIND_IT = "engine_get_screen with screen find finds an instance by its business key."

/** Every screen, in the order the tool's input names them. */
export const SCREENS: { readonly [K in ScreenKind]: ScreenEntry<ScreenForms[K]> } = {
  engine: screen({
    takes: [],
    read: async (engine) => formOf(await buildEngineScreenData(engine), ["webApp"]),
  }),
  process: screen({
    takes: ["processDefinitionKey", "tenantId", "version"],
    needs: ["processDefinitionKey"],
    read: async (engine, { processDefinitionKey: process, tenantId, version }) =>
      formOf(await buildProcessScreenData(engine, { process, tenantId, version }), [
        "webApp",
        "versionsAnsweredAt",
      ]),
  }),
  instance: screen({
    takes: ["processInstanceId"],
    needs: ["processInstanceId"],
    read: async (engine, { processInstanceId }) =>
      formOf(await buildInstanceScreenData(engine, processInstanceId), ["webApp", "causes"]),
  }),
  instances: screen({
    takes: [...PROCESS, "scope", "activityId", "businessKey", "variables", "after"],
    needs: ["scope"],
    cursor: (dialect, after) => dialect.cursor(after),
    // In the names of the web app's instance list, whose floor it shares.
    read: (engine, asked) => {
      const { processDefinitionId, processDefinitionKey, activityId, ...filters } = asked
      const process = { definitionId: processDefinitionId, process: processDefinitionKey }
      return buildInstanceListForm(engine, { ...process, element: activityId, ...filters })
    },
  }),
  find: screen({
    takes: ["text"],
    needs: ["text"],
    read: (engine, { text }) => buildFindData(engine, text),
  }),
  incidents: screen({
    takes: [
      ...PROCESS,
      "processInstanceId",
      "activityId",
      "incidentType",
      "incidentTimestampAfter",
      "incidentTimestampBefore",
      "after",
    ],
    cursor: (dialect, after, { activityId }) => dialect.incidentCursor(after, activityId),
    foreignInstance: FIND_IT,
    read: buildIncidentListData,
  }),
  jobs: screen({
    takes: [...PROCESS, "processInstanceId", "activityId", "failedOnly", "after"],
    cursor: (dialect, after, { activityId }) => dialect.jobCursor(after, activityId),
    read: buildJobListData,
  }),
  tasks: screen({
    takes: [...PROCESS, "processInstanceId", "activityId", "after"],
    cursor: (dialect, after) => dialect.taskCursor(after),
    read: buildTaskListData,
  }),
  causes: screen({
    takes: [
      "processDefinitionKey",
      "tenantId",
      "activityId",
      "incidentType",
      "incidentTimestampBefore",
      "messageSignature",
      "after",
    ],
    // In the names of the incident screen's feed, whose floors it shares.
    read: (engine, { processDefinitionKey: process, ...filters }) =>
      buildCauseListData(engine, { process, ...filters }),
  }),
}

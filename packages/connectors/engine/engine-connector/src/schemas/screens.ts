import { z } from "zod"
import { BOARD_ID } from "../board-files.js"
import { engineDateParam } from "./shared.js"

/** The screens of the web app whose JSON form `engine_get_screen` returns. */
const SCREEN_KINDS = [
  "engine",
  "process",
  "instance",
  "instances",
  "find",
  "incidents",
  "jobs",
  "tasks",
  "causes",
] as const

export type ScreenKind = (typeof SCREEN_KINDS)[number]

/**
 * The scopes of an instance list, in the words of its form (the screens' `InstanceScopeCode`, which
 * the instance list's request types them by, so the compiler holds the two together).
 */
export const INSTANCE_SCOPES = ["running", "withIncident", "ended", "all"] as const

export type InstanceScope = (typeof INSTANCE_SCOPES)[number]

/** What the search takes: an instance's id or its exact business key, trimmed. */
export const findText = z.string().trim().min(1).max(256)

/**
 * One screen and the ids it takes, as the cockpit's `view` names them: a process by its key and its
 * tenant (every version's counts, the badges of one version, the latest without `version`; without
 * `tenantId` the process its key names alone, engine-core's `ProcessTenants`), an instance by its
 * id; an instance list by the version's id or by a process across its versions, its key and its
 * tenant as the process screen takes them (#767 B7; the whole engine without either), with the
 * instance list feed's scope, element, business key and cursor in the model's names; a search by
 * its text, as the search's feed takes it; an incident list by the version's id or by a process
 * alike (the whole engine without either), narrowed by an instance, an element, a type and a window
 * of when they were raised in the names `engine_list_incidents` takes them by (#841 M5), and its
 * cursor, as the incident list's feed takes them; a job list alike, every open job or those without
 * retries alone (`failedOnly`, the name the cockpit's jobs view takes it by), and a task list alike,
 * each at an element (`activityId`) or of an instance (`processInstanceId`), the names the model's
 * other tools give them (the job list's since #941); the open root incidents by process and cause (#671), narrowed by a process in its
 * tenant, an element, a type and a time they were raised before as the incident list takes them, and
 * by a message's signature (`messageSignature`, the name the cockpit's cause takes it by), a cause's
 * later page by its cursor.
 * Which screen takes which id is the tool's rule (tools/screens.ts), since the registrar takes a
 * flat shape.
 */
export const getScreenInput = z.object({
  screen: z.enum(SCREEN_KINDS),
  processDefinitionKey: z
    .string()
    .min(1)
    .optional()
    .describe("process (required), instances, incidents, jobs, tasks, causes."),
  tenantId: z
    .string()
    .min(1)
    .optional()
    .describe("process, instances, incidents, jobs, tasks, causes."),
  version: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("process: the version's number; the latest without it."),
  processInstanceId: z
    .string()
    .min(1)
    .optional()
    .describe("instance (required), incidents, jobs, tasks."),
  processDefinitionId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "instances, incidents, jobs, tasks: a version's id (screen process: data.selected.id; on Camunda 8 a number, " +
        "never the BPMN process id); the whole engine without it or a key.",
    ),
  scope: z
    .enum(INSTANCE_SCOPES)
    .optional()
    .describe("instances (required); withIncident: running with an open incident."),
  activityId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "instances: active at this element; incidents, causes: raised at it; jobs, tasks: waiting at it.",
    ),
  businessKey: z.string().min(1).optional().describe("instances: the exact business key."),
  incidentType: z.string().min(1).optional().describe("incidents, causes."),
  incidentTimestampAfter: engineDateParam("incidents."),
  incidentTimestampBefore: engineDateParam("incidents, causes."),
  messageSignature: z.string().min(1).optional().describe("causes: a group's signature."),
  failedOnly: z.boolean().optional().describe("jobs: only jobs without retries."),
  after: z
    .string()
    .min(1)
    .optional()
    .describe("instances, incidents, jobs, tasks, causes: the next of the page before."),
  text: findText.optional().describe("find (required): an instance's id or exact business key."),
})

/** A board of the server's board files, by its id, as the cockpit's `board` takes it. */
export const getBoardInput = z.object({
  board: z.string().regex(BOARD_ID).describe("Its id, as engine_list_engines lists the boards."),
})

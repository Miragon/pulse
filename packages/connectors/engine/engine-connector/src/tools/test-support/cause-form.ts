/**
 * The cause list's JSON form of version 2 (#671, slice S4) as a strict schema, as screen-forms.ts
 * holds the other forms of @miragon/pulse-screens: every key `CauseListData` names and nothing
 * else, held to the type by the compiler. A form that parses here is the one a page knows by its
 * version: the processes, the groups, the types, the totals and the read of a first page, `null`
 * on a later page of a cause's incidents and where a cluster lists no process, the cause's count at
 * its element (`null` where it failed) and its rows, a version the engine no longer answers left
 * out, and what the engine holds beyond the list (`unread`).
 */

import { z } from "zod"
import type { CauseListData } from "@miragon/pulse-screens"
import { count, definitionRef, id, incidentJob, text } from "./screen-forms.js"

const instant = z.iso.datetime({ offset: true })

const filter = z.strictObject({
  bpmnProcessId: id.optional(),
  tenantId: id.nullable().optional(),
  elementId: id.optional(),
  type: text.optional(),
  signature: text.optional(),
  before: instant.optional(),
  search: text.optional(),
})

const head = z.strictObject({
  bpmnProcessId: id,
  tenantId: id.optional(),
  name: text.optional(),
  running: count.optional(),
  withIncident: count.optional(),
  incidents: count,
  incidentsAtLeast: z.literal(true).optional(),
  unlisted: z.literal(true).optional(),
  read: count,
  lastHour: count,
  lastHourAtLeast: z.literal(true).optional(),
  moreCauses: count,
})

const group = z.strictObject({
  bpmnProcessId: id,
  tenantId: id.optional(),
  elementId: id,
  type: text,
  signature: text,
  key: text,
  message: text.max(300),
  rootCause: text.optional(),
  count,
  countAtLeast: z.literal(true).optional(),
  lastHour: count,
  lastHourAtLeast: z.literal(true).optional(),
  newest: z.strictObject({
    incidentId: id,
    instanceId: id,
    definitionId: id,
    version: z.number().int().min(1).optional(),
    createdAt: instant,
  }),
})

const row = z.strictObject({
  id,
  instanceId: id,
  definition: definitionRef.extend({ version: z.number().int().min(1).optional() }),
  elementId: id,
  type: text,
  message: text,
  createdAt: instant,
  retriesLeft: count.optional(),
  job: incidentJob.optional(),
})

export const CAUSE_LIST_FORM: z.ZodType<CauseListData> = z.strictObject({
  engine: id,
  asOf: instant,
  filter,
  read: z.strictObject({
    limit: count,
    incidents: count,
    complete: z.boolean(),
    olderBefore: instant.nullable(),
  }),
  totals: z
    .strictObject({
      processes: count,
      incidents: count,
      incidentsAtLeast: z.literal(true).optional(),
      lastHour: count,
      lastHourAtLeast: z.literal(true).optional(),
    })
    .nullable(),
  processes: z.array(head).nullable(),
  groups: z.array(group).nullable(),
  types: z.array(text).nullable(),
  cause: z
    .strictObject({
      atElement: z
        .strictObject({ count, atLeast: z.literal(true).optional() })
        .nullable()
        .optional(),
      rows: z.array(row),
      next: id.nullable(),
    })
    .optional(),
  unread: z
    .array(z.enum(["outsideAnyProcess", "noProcessListed"]))
    .min(1)
    .optional(),
})

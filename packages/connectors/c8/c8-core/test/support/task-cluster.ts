import { page, searchOf } from "./fake-transport.js"
import { STARTED_AT } from "./rows.js"

export type TaskRow = Readonly<Record<string, unknown>>

const MOST_COUNTED = 10_000

export const OPEN_STATES = [
  "CREATING",
  "CREATED",
  "ASSIGNING",
  "UPDATING",
  "COMPLETING",
  "CANCELING",
]

export function taskRow(key: string, extra: object = {}): TaskRow {
  return {
    userTaskKey: key,
    name: "Review order",
    state: "CREATED",
    assignee: null,
    elementId: "Review",
    candidateGroups: [],
    candidateUsers: [],
    processDefinitionId: "order",
    processName: "Order",
    creationDate: STARTED_AT,
    completionDate: null,
    followUpDate: null,
    dueDate: null,
    tenantId: "<default>",
    externalFormReference: null,
    processDefinitionVersion: 2,
    customHeaders: {},
    priority: 50,
    elementInstanceKey: "300",
    processDefinitionKey: "100",
    processInstanceKey: "200",
    formKey: null,
    ...extra,
  }
}

function holds(value: unknown, condition: unknown): boolean {
  const among = (condition as { readonly $in?: readonly unknown[] } | null)?.$in
  if (among !== undefined) {
    return among.includes(value)
  }
  if (typeof condition === "object") {
    throw new Error(`the fake cluster knows no condition ${JSON.stringify(condition)}`)
  }
  return value === condition
}

function oldestFirst(left: TaskRow, right: TaskRow): number {
  const created = String(left.creationDate).localeCompare(String(right.creationDate))
  return created === 0
    ? Number(BigInt(String(left.userTaskKey)) - BigInt(String(right.userTaskKey)))
    : created
}

export function taskSearchOver(rows: readonly TaskRow[], counted = MOST_COUNTED) {
  return (body: string): unknown => {
    const { filter, page: window } = searchOf(body)
    const conditions = Object.entries(filter)
    const found = rows
      .filter((row) => conditions.every(([field, condition]) => holds(row[field], condition)))
      .toSorted(oldestFirst)
    const from = window.after === undefined ? 0 : Number(window.after)
    const items = found.slice(from, from + window.limit)
    return page(items, {
      totalItems: Math.min(found.length, counted),
      hasMoreTotalItems: found.length > counted,
      endCursor: items.length === 0 ? null : String(from + items.length),
    })
  }
}

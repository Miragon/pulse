import { page, searchOf } from "./fake-transport.js"
import { STARTED_AT } from "./rows.js"

export type JobRow = Readonly<Record<string, unknown>>

type Operator = (value: unknown, operand: unknown) => boolean

const MOST_COUNTED = 10_000

const OPERATORS: Readonly<Record<string, Operator>> = {
  $exists: (value, operand) => (value !== null && value !== undefined) === operand,
  $neq: (value, operand) => value !== operand,
  $lte: (value, operand) => typeof value === "number" && value <= Number(operand),
}

export function jobRow(key: string, extra: object = {}): JobRow {
  return {
    jobKey: key,
    type: "charge-payment",
    worker: "pulse",
    state: "CREATED",
    kind: "BPMN_ELEMENT",
    retries: 3,
    hasFailedWithRetriesLeft: false,
    processDefinitionId: "order",
    processDefinitionKey: "100",
    processInstanceKey: "200",
    elementId: "Charge",
    elementInstanceKey: "300",
    tenantId: "<default>",
    errorMessage: null,
    endTime: null,
    creationTime: STARTED_AT,
    ...extra,
  }
}

function holds(value: unknown, condition: unknown): boolean {
  if (typeof condition !== "object" || condition === null) {
    return value === condition
  }
  return Object.entries(condition).every(([name, operand]) => {
    const operator = OPERATORS[name]
    if (operator === undefined) {
      throw new Error(`the fake cluster knows no operator ${name}`)
    }
    return operator(value, operand)
  })
}

function inSearchOrder(left: JobRow, right: JobRow): number {
  const retries = Number(left.retries) - Number(right.retries)
  return retries === 0
    ? Number(BigInt(String(left.jobKey)) - BigInt(String(right.jobKey)))
    : retries
}

export function jobSearchOver(rows: readonly JobRow[], counted = MOST_COUNTED) {
  return (body: string): unknown => {
    const { filter, page: window } = searchOf(body)
    const conditions = Object.entries(filter)
    const found = rows
      .filter((row) => conditions.every(([field, condition]) => holds(row[field], condition)))
      .toSorted(inSearchOrder)
    const from = window.after === undefined ? 0 : Number(window.after)
    const items = found.slice(from, from + window.limit)
    return page(items, {
      totalItems: Math.min(found.length, counted),
      hasMoreTotalItems: found.length > counted,
      endCursor: items.length === 0 ? null : String(from + items.length),
    })
  }
}

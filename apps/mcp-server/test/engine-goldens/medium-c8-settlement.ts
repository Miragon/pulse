import type { Rows } from "./medium-c8-search.js"
import type { Segment } from "./medium-segments.js"

/**
 * The settlement run of the medium Camunda 8 cluster (medium-c8-world.ts, shape `settlement`): the
 * one running instance of the process `settlement`, which settles the day's 12,000 order lines at
 * once in the parallel multi-instance service task `settle` (`LINES`): the first 1,500 settled, the
 * rest open, every 50th open one failed for good, an incident of type JOB_NO_RETRIES (210). Each
 * line holds a variable of its own, `line`, local to its element instance. So an instance read
 * crosses every cap of its lists: 12,002 steps, 10,501 active element instances (the multi-instance
 * body and the open lines) and 10,500 open jobs, each more than the 10,000 rows c8-core reads of
 * them, 12,002 variables past the 1,000 it reads and 210 incidents past the 200 it reads; the
 * scopes of the settled lines' variables lie off the read path (neither among the newest 10,000
 * steps nor active), so each is read by its key, and so are the jobs of the failed lines past the
 * 10,000 active element instances read. The rows are pure functions of the instance's key, its
 * start, its definition and its tenant (`RunOf`), each made when a read takes it. Its keys after
 * the instance's own 16 (`STRIDE`): its lines' element instances, then their jobs, their incidents
 * and their variables, `LINES` keys each; the start event's and the body's are its parts 1 and 2.
 */

export const LINES = 12_000
export const SETTLED = 1_500
const FAIL_EVERY = 50

/** The keys of one instance in the world's layout (medium-c8-world.ts' STRIDE). */
const STRIDE = 16
const PARTS = { start: 1, body: 2, variables: 11 } as const

/** What a row of the run needs of its instance: its key, start, definition and tenant. */
export interface RunOf {
  readonly key: number
  readonly started: number
  readonly definitionKey: string
  readonly tenantId: string
}

const KINDS = ["line", "job", "incident", "variable"] as const

type LineKind = (typeof KINDS)[number]

/** An element instance of the run: the start event, the multi-instance body or a line's. */
type RunElement =
  | { readonly kind: "start" }
  | { readonly kind: "body" }
  | { readonly kind: "line"; readonly line: number }

/** What a key past the instance's names: an element instance, or a line's job, incident or variable. */
export type RunPart = RunElement | { readonly kind: LineKind; readonly line: number }

/** The part of the run a key's offset from the instance's names; undefined for none. */
export function runPart(part: number): RunPart | undefined {
  if (part === PARTS.start) return { kind: "start" }
  if (part === PARTS.body) return { kind: "body" }
  const kind = part < STRIDE ? undefined : KINDS[Math.floor((part - STRIDE) / LINES)]
  return kind === undefined ? undefined : { kind, line: (part - STRIDE) % LINES }
}

/** The offsets of the run's keys past the instance's: every key it names lies below. */
export const RUN_KEYS = STRIDE + KINDS.length * LINES

const offsetOf = (kind: LineKind, line: number) => STRIDE + KINDS.indexOf(kind) * LINES + line

const keyAt = (run: RunOf, offset: number) => String(run.key + offset)

export const isOpen = (line: number) => line >= SETTLED
export const hasFailed = (line: number) => isOpen(line) && line % FAIL_EVERY === 0

/** How many lines failed; the `j`-th of them, the newest incident first: the highest line. */
export const FAILED = Math.floor((LINES - 1 - SETTLED) / FAIL_EVERY) + 1
const failedAt = (j: number) => SETTLED + (FAILED - 1 - j) * FAIL_EVERY

/** When the lines started after the run, a settled one ended, a failed one raised its incident. */
const LINES_AFTER = 2_000
const settledAfter = (line: number) => LINES_AFTER + 1_000 + line * 10
const raisedAt = (run: RunOf, line: number) => run.started + 60_000 + line * 10

const date = (time: number) => new Date(time).toISOString()

const common = (run: RunOf) => ({
  processDefinitionId: "settlement",
  tenantId: run.tenantId,
  processInstanceKey: String(run.key),
  rootProcessInstanceKey: String(run.key),
  processDefinitionKey: run.definitionKey,
})

/** An element instance's own fields, its key's offset, and when it started and ended after the run. */
function elementOf(element: RunElement) {
  if (element.kind === "start") {
    const start = { elementId: "start", elementName: "Day closed", type: "START_EVENT" }
    return { ...start, offset: PARTS.start, at: 0, end: 1_000 }
  }
  const settle = { elementId: "settle", elementName: "Settle" }
  if (element.kind === "body") {
    return { ...settle, type: "MULTI_INSTANCE_BODY", offset: PARTS.body, at: 1_000, end: undefined }
  }
  const { line } = element
  const end = isOpen(line) ? undefined : settledAfter(line)
  return { ...settle, type: "SERVICE_TASK", offset: offsetOf("line", line), at: LINES_AFTER, end }
}

/** An element instance of the run, as `/element-instances` gives it. */
export function runElementRow(run: RunOf, element: RunElement) {
  const { offset, at, end, ...fields } = elementOf(element)
  const failed = element.kind === "line" && hasFailed(element.line) ? element.line : undefined
  return {
    ...fields,
    startDate: date(run.started + at),
    endDate: end === undefined ? null : date(run.started + end),
    state: end === undefined ? "ACTIVE" : "COMPLETED",
    hasIncident: failed !== undefined || element.kind === "body",
    elementInstanceKey: keyAt(run, offset),
    incidentKey: failed === undefined ? null : keyAt(run, offsetOf("incident", failed)),
    ...common(run),
  }
}

/** The element instance a part names; none for a line's job, incident or variable. */
export function runElementAt(run: RunOf, part: RunPart) {
  if (part.kind === "start" || part.kind === "body") return runElementRow(run, { kind: part.kind })
  return part.kind === "line" ? runElementRow(run, { kind: "line", line: part.line }) : undefined
}

/** The run's element instances in start order (their keys' order): start, body, every line. */
export const runSteps = (run: RunOf): Rows => ({
  count: 2 + LINES,
  row: (j) => {
    if (j >= 2) return runElementRow(run, { kind: "line", line: j - 2 })
    return runElementRow(run, { kind: j === 0 ? "start" : "body" })
  },
})

/** Its active element instances in start order: the body, then the open lines. */
export const runActive = (run: RunOf): Rows => ({
  count: 1 + LINES - SETTLED,
  row: (j) =>
    runElementRow(run, j === 0 ? { kind: "body" } : { kind: "line", line: SETTLED + j - 1 }),
})

/** The job of a line: completed where it settled, failed for good where it failed. */
export function runJobRow(run: RunOf, line: number) {
  const state = isOpen(line) ? (hasFailed(line) ? "FAILED" : "CREATED") : "COMPLETED"
  return {
    jobKey: keyAt(run, offsetOf("job", line)),
    type: "settle-line",
    worker: "",
    state,
    kind: "BPMN_ELEMENT",
    retries: state === "FAILED" ? 0 : 3,
    elementId: "settle",
    elementInstanceKey: keyAt(run, offsetOf("line", line)),
    creationTime: date(run.started + LINES_AFTER),
    ...common(run),
  }
}

/** The line whose element instance, job or incident a key names, of the run; undefined for none. */
export function lineOf(run: RunOf, key: string, kind: LineKind): number | undefined {
  const part = runPart(Number(key) - run.key)
  return part?.kind === kind && "line" in part ? part.line : undefined
}

/** A failed line's incident; none for another line. */
export function runIncidentRow(run: RunOf, line: number) {
  if (!hasFailed(line)) return undefined
  return {
    errorType: "JOB_NO_RETRIES",
    errorMessage: `Order line ${String(line)}: ledger account closed`,
    elementId: "settle",
    creationTime: date(raisedAt(run, line)),
    state: "ACTIVE",
    incidentKey: keyAt(run, offsetOf("incident", line)),
    elementInstanceKey: keyAt(run, offsetOf("line", line)),
    jobKey: keyAt(run, offsetOf("job", line)),
    ...common(run),
  }
}

/** The run's open incidents as a segment of their lines, the newest first: both keys fall. */
export function runIncidents(run: RunOf): Segment<number> {
  return {
    count: FAILED,
    row: failedAt,
    keys: {
      incident: (j) => raisedAt(run, failedAt(j)),
      id: (j) => run.key + offsetOf("incident", failedAt(j)),
    },
  }
}

/**
 * The run's two variables of its own: the day, and its lines, a value a cluster hands out cut
 * (`isTruncated`, the start of its JSON).
 */
const RUN_VARIABLES = [
  { name: "day", value: JSON.stringify("2026-10-09"), isTruncated: false },
  { name: "lines", value: '["order-line-0","order-line-1",', isTruncated: true },
] as const

/** The run's variables in key order: its own two, then each line's. */
export const runVariables = (run: RunOf): Rows => ({
  count: RUN_VARIABLES.length + LINES,
  row: (j) => {
    const line = j - RUN_VARIABLES.length
    const own = line < 0
    const variable = own
      ? RUN_VARIABLES[j]
      : { name: "line", value: JSON.stringify(`order-line-${String(line)}`), isTruncated: false }
    return {
      ...variable,
      tenantId: run.tenantId,
      variableKey: keyAt(run, own ? PARTS.variables + j : offsetOf("variable", line)),
      scopeKey: keyAt(run, own ? 0 : offsetOf("line", line)),
      processInstanceKey: String(run.key),
      rootProcessInstanceKey: String(run.key),
    }
  },
})

/** The run's element statistics: the start event passed, the lines open, failed and settled. */
export const runStatistics = () => [
  { elementId: "start", active: 0, canceled: 0, incidents: 0, completed: 1 },
  {
    elementId: "settle",
    active: LINES - SETTLED - FAILED,
    canceled: 0,
    incidents: FAILED,
    completed: SETTLED,
  },
]

/** The run's diagram: the lines settled by a parallel multi-instance service task. */
export const RUN_DIAGRAM =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
  'xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="d" targetNamespace="t">' +
  '<bpmn:process id="settlement" name="Settlement" isExecutable="true">' +
  '<bpmn:startEvent id="start" name="Day closed"/>' +
  '<bpmn:serviceTask id="settle" name="Settle"><bpmn:extensionElements>' +
  '<zeebe:taskDefinition type="settle-line" retries="3"/></bpmn:extensionElements>' +
  "<bpmn:multiInstanceLoopCharacteristics><bpmn:extensionElements>" +
  '<zeebe:loopCharacteristics inputCollection="=lines" inputElement="line"/>' +
  "</bpmn:extensionElements></bpmn:multiInstanceLoopCharacteristics></bpmn:serviceTask>" +
  '<bpmn:endEvent id="end" name="Settled"/>' +
  "</bpmn:process></bpmn:definitions>"

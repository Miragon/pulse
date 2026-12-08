import { expect } from "vitest"
import type { Data, Form } from "./facts.js"
import type { Answer, OperatorTask } from "./replay.js"

/**
 * The operator task of the cause list (#671, slice S5) on either dialect: which failure holds the
 * most open incidents, and how many. A model reads the engine's open root incidents by process and
 * cause (`engine_get_screen`, `causes`), whose process heads are the engine's counts and whose
 * groups stand on its newest incidents alone, lower bounds where that read stopped; so it takes the
 * process that holds the most, its largest cause there, and asks for that cause by its process,
 * element, type and message, whose count at its element and type is the engine's. On the medium
 * Camunda 7 engine of camunda7-reads.ts its card declined at charge, counted exactly; on the medium
 * cluster of camunda8-tasks.ts payment's outage, past what the cluster counts.
 */

interface Head {
  readonly bpmnProcessId: string
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

interface Group {
  readonly bpmnProcessId: string
  readonly elementId: string
  readonly type: string
  readonly signature: string
  readonly count: number
  readonly countAtLeast?: true
}

type Causes = Form<{
  read: { complete: boolean }
  processes: Head[]
  groups: Group[]
  cause?: { atElement: { count: number; atLeast?: true } | null; rows: Data[] }
}>

/** What the cause list says of the engine: the process that holds the most, its largest cause. */
function largestOf({ json }: Answer) {
  const { read, processes, groups } = (json as Causes).data
  // Its groups stand on its newest incidents alone: a read that stopped counts lower bounds.
  expect(read.complete).toBe(false)
  expect(groups.every(({ countAtLeast }) => countAtLeast === true)).toBe(true)
  const [head] = [...processes].sort((left, right) => right.incidents - left.incidents)
  const [cause] = groups
    .filter(({ bpmnProcessId }) => bpmnProcessId === head?.bpmnProcessId)
    .sort((left, right) => right.count - left.count)
  expect(cause).toBeDefined()
  return { head, cause }
}

/** The cause's arguments by its process, element, type and message. */
const causeArgs = ({ cause }: { cause?: Group }) => ({
  screen: "causes",
  processDefinitionKey: cause?.bpmnProcessId,
  activityId: cause?.elementId,
  incidentType: cause?.type,
  messageSignature: cause?.signature,
})

/** The task on `dialect`: what its largest process and cause are, and how the engine counts it. */
function largestCause(
  dialect: "camunda7" | "camunda8",
  facts: (
    largest: { head: Head; cause: Group },
    counted: NonNullable<Causes["data"]["cause"]>,
  ) => void,
): OperatorTask {
  return {
    id: `${dialect}/largest-cause`,
    asks: "Which failure holds the most open incidents, and how many?",
    steps: [
      { tool: "engine_get_screen", args: { screen: "causes" }, answers: largestOf },
      {
        tool: "engine_get_screen",
        args: (kept) => causeArgs(kept),
        answers: ({ json }, kept) => {
          const { cause } = (json as Causes).data
          expect(cause?.rows.length).toBeGreaterThan(0)
          const at = new Set(
            cause?.rows.map(({ elementId, type }) => `${String(elementId)}/${String(type)}`),
          )
          const largest = kept as { head: Head; cause: Group }
          expect([...at]).toEqual([`${largest.cause.elementId}/${largest.cause.type}`])
          facts(largest, cause ?? expect.fail("no cause"))
        },
      },
    ],
  }
}

/** Camunda 7: an exact head, and the cause counted exactly at its element and type. */
export const LARGEST_CAUSE_C7 = largestCause("camunda7", ({ head, cause }, counted) => {
  expect(head.incidentsAtLeast).toBeUndefined()
  expect(cause).toMatchObject({ elementId: "charge", type: "failedJob" })
  expect(counted.atElement?.atLeast).toBeUndefined()
  expect(counted.atElement?.count).toBeGreaterThanOrEqual(cause.count)
  expect(counted.atElement?.count).toBeLessThanOrEqual(head.incidents)
})

/** A cluster: payment's outage, its head and its count past what the cluster counts. */
export const LARGEST_CAUSE_C8 = largestCause("camunda8", ({ head, cause }, counted) => {
  expect(head).toMatchObject({
    bpmnProcessId: "payment",
    incidents: 10_000,
    incidentsAtLeast: true,
  })
  expect(cause).toMatchObject({ elementId: "charge", type: "JOB_NO_RETRIES" })
  expect(cause.signature).toContain("card gateway unreachable")
  expect(counted.atElement).toStrictEqual({ count: 10_000, atLeast: true })
})

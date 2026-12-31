/**
 * The same instance on every surface, the CLI's half on a Camunda 8 cluster (#963): c8-core's
 * recorded screen engine (`C8_SCREEN_ENGINE`, the kit's world on a cluster) served on loopback and
 * read by `pulse inspect`, end to end over the CLI's own wire: DSP-3001, which waits at its call
 * activity for the incident of the instance it called, and that instance. Each is held to the
 * instance screen the recording expects, which the server's `engine_inspect_process_instance` is
 * held to beside it (engine-connector's cluster-inspect.numbers.test.ts), so the two answer alike.
 * It asks only what the recording answers: the reads of the screen.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import { startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { execute, fakeRuntime } from "../../test/support/fake-runtime.js"
import type { ClusterInstanceView } from "../workflow/cluster-inspect.js"
import { run } from "./run.js"

interface LiesIn {
  readonly instanceId: string
}

/** What the test reads of an instance screen (@miragon/pulse-screens, no dependency of the CLI). */
interface Screen {
  readonly instance: {
    readonly id: string
    readonly businessKey?: string
    readonly startedAt: string
    readonly definition: {
      readonly id: string
      readonly bpmnProcessId: string
      readonly version: number
      readonly name: string
    }
  }
  readonly caller: LiesIn | null
  readonly waits: readonly {
    readonly elementId: string
    readonly elementName: string
    readonly kind: string
    readonly since: string
    readonly incidentId?: string
    readonly taskType?: string
    readonly retriesLeft?: number
    readonly liesIn?: LiesIn | null
  }[]
  readonly incidents: readonly {
    readonly rootIncident: LiesIn & { readonly id: string }
    readonly elementId: string
    readonly type: string
    readonly message: string
    readonly rootCauseLine: string
    readonly createdAt: string
    readonly job: { readonly id: string }
    readonly liesIn?: LiesIn | null
  }[]
  readonly calls: readonly {
    readonly instances: readonly { readonly id: string; readonly bpmnProcessId: string }[]
  }[]
  readonly path: readonly {
    readonly elementId: string
    readonly startedAt: string
    readonly endedAt?: string
  }[]
  readonly variables: readonly { readonly name: string; readonly valueJson: string }[]
}

const EXPECTED = C8_SCREEN_ENGINE.expected as Record<"instance" | "calledInstance", Screen>
const CALLER = EXPECTED.instance.instance.id

/** What `pulse inspect` with `args` prints over the recording, which answers all it asks. */
async function inspected(args: readonly string[]): Promise<ClusterInstanceView> {
  const served = await startRecordedEngine(C8_SCREEN_ENGINE.answers)
  try {
    const runtime = fakeRuntime({
      env: { PULSE_CLI_URL: `${served.origin}/v2`, PULSE_CLI_FLAVOR: "camunda8" },
      fetch: globalThis.fetch,
      now: () => Date.parse(C8_SCREEN_ENGINE.asOf),
    })
    const outcome = await execute(run, ["inspect", ...args], runtime)
    expect(outcome.stderr, outcome.stderr).toBe("")
    expect(outcome.code).toBe(0)
    expect(served.unanswered).toEqual([])
    return JSON.parse(outcome.stdout) as ClusterInstanceView
  } finally {
    await served.close()
  }
}

/** The called instance a wait or an incident lies in; none for the instance's own. */
const heldIn = (liesIn: LiesIn | null | undefined) =>
  liesIn === null || liesIn === undefined ? {} : { processInstanceId: liesIn.instanceId }

/** The instance screen in the keys of the inspection, each list as `pulse inspect` prints it. */
function asInspected({ instance, caller, ...screen }: Screen) {
  const { definition } = instance
  return {
    id: instance.id,
    businessKey: instance.businessKey,
    definition: {
      key: definition.bpmnProcessId,
      version: definition.version,
      name: definition.name,
      id: definition.id,
    },
    state: "ACTIVE",
    startTime: instance.startedAt,
    ...(caller === null ? {} : { parentId: caller.instanceId }),
    waitingAt: screen.waits.map((wait) => ({
      ...heldIn(wait.liesIn),
      activityId: wait.elementId,
      activityName: wait.elementName,
      activityType: null,
      since: wait.since,
      incidentId: wait.incidentId,
      kind: wait.kind,
      jobId: screen.incidents.find(({ rootIncident }) => rootIncident.id === wait.incidentId)?.job
        .id,
      taskType: wait.taskType,
      retries: wait.retriesLeft,
    })),
    incidents: screen.incidents.map((card) => ({
      id: card.rootIncident.id,
      type: card.type,
      activityId: card.elementId,
      ...heldIn(card.liesIn),
      message: card.message.split("\n", 1)[0],
      rootCause: card.rootCauseLine,
      jobId: card.job.id,
      since: card.createdAt,
      stacktrace: card.message.split("\n"),
    })),
    children: screen.calls.flatMap(({ instances }) =>
      instances.map(({ id, bpmnProcessId }) => ({
        id,
        parentId: instance.id,
        key: bpmnProcessId,
        state: "ACTIVE",
      })),
    ),
    variables: Object.fromEntries(
      screen.variables.map(({ name, valueJson }) => [name, JSON.parse(valueJson) as unknown]),
    ),
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_SCREEN_ENGINE.asOf) })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("pulse inspect over c8-core's recorded screen engine", () => {
  it.each([
    ["DSP-3001, which waits in the instance it called", EXPECTED.instance],
    ["the instance DSP-3001 called", EXPECTED.calledInstance],
  ])("prints what the instance screen shows of %s", async (_name, screen) => {
    const { timeline, unread, next, rootId, ...view } = await inspected([
      screen.instance.id,
      "--history",
      "--stacktrace",
    ])

    expect(view).toEqual(asInspected(screen))
    expect(
      timeline?.map(({ activityId, startTime, endTime }) => [activityId, startTime, endTime]),
    ).toEqual(screen.path.map((row) => [row.elementId, row.startedAt, row.endedAt]))
    expect(rootId).toBe(screen.caller === null ? undefined : null)
    expect(unread).toEqual([
      ...(screen.caller === null ? [] : ["rootId"]),
      "waitingAt.activityType",
      "waitingAt.workerId",
      "waitingAt.lockExpirationTime",
      "waitingAt.errorMessage",
      ...(screen.calls.length === 0 ? [] : ["children.version", "children.businessKey"]),
      "timeline.activityType",
      "timeline.assignee",
      "timeline.calledProcessInstanceId",
      "timeline.incidents",
    ])
    expect(next).toEqual([])
  })

  it("leaves the text of an incident and the path out unless asked", async () => {
    const view = await inspected([CALLER, "--no-variables"])
    expect(view).not.toHaveProperty("timeline")
    expect(view).not.toHaveProperty("variables")
    expect(view.incidents).toEqual([expect.not.objectContaining({ stacktrace: expect.anything() })])
  })
})

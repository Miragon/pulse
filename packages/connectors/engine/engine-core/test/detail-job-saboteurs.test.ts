import { describe, expect, test } from "vitest"
import { ElementId, JobId, TaskId, type WaitState } from "../src/index.js"
import { CASE } from "../src/testing/index.js"
import { LawHarnesses, type WorldSabotage } from "./support/law-harnesses.js"
import { without } from "./support/window-filters.js"

type AsyncWait = Extract<WaitState, { readonly kind: "asyncContinuation" }>

type JobWait = AsyncWait & { readonly jobId: JobId }

const EVERY_JOB = { limit: 50 } as const

function namesItsJob(wait: WaitState): wait is JobWait {
  return wait.kind === "asyncContinuation" && wait.jobId !== undefined
}

function eachJobWait(
  rename: (wait: JobWait, foreign: JobId) => readonly WaitState[],
): WorldSabotage {
  return (runtime) => ({
    getInstanceDetail: async (instanceId) => {
      const detail = await runtime.getInstanceDetail(instanceId)
      const { items } = await runtime.searchJobs({}, EVERY_JOB)
      const foreign = items.find((job) => job.instanceId !== instanceId)?.id ?? JobId("none")
      return (
        detail && {
          ...detail,
          waitStates: detail.waitStates.flatMap((wait) =>
            namesItsJob(wait) ? rename(wait, foreign) : [wait],
          ),
        }
      )
    },
  })
}

const SABOTAGES: readonly (readonly [string, WorldSabotage])[] = [
  ["a wait at a job names no job", eachJobWait((wait) => [without(wait, ["jobId"])])],
  [
    "a wait of a called instance names no job",
    (runtime) => ({
      getInstanceDetail: async (instanceId) => {
        const detail = await runtime.getInstanceDetail(instanceId)
        return (
          detail && {
            ...detail,
            waitStates: detail.waitStates.map((wait) =>
              wait.instanceId === instanceId ? wait : without(wait, ["jobId"]),
            ),
          }
        )
      },
    }),
  ],
  [
    "a second wait names a job the search does not list",
    eachJobWait((wait) => [
      wait,
      { kind: "timer", instanceId: wait.instanceId, elementId: wait.elementId, jobId: JobId("x") },
    ]),
  ],
  [
    "a wait names a job of its own making",
    eachJobWait((wait) => [{ ...wait, jobId: JobId(`wait-at-${wait.elementId}`) }]),
  ],
  [
    "a wait names another instance's job",
    eachJobWait((wait, foreign) => [{ ...wait, jobId: foreign }]),
  ],
  ["a second wait names the same job", eachJobWait((wait) => [wait, { ...wait }])],
  [
    "a wait at another element names the job",
    eachJobWait((wait) => [
      without(wait, ["jobId"]),
      { kind: "timer", instanceId: wait.instanceId, elementId: ElementId("x"), jobId: wait.jobId },
    ]),
  ],
]

describe("the law of a wait's job", () => {
  test("holds on the fake, whose waits name their jobs", async () => {
    expect(await LawHarnesses.failingLaws()).toEqual([])
  })

  test("catches waits that name no job where the job search names no element either", async () => {
    const unnamed = eachJobWait((wait) => [without(wait, ["jobId"])])
    const failing = await LawHarnesses.failingLaws((runtime, worlds) => ({
      ...unnamed(runtime, worlds),
      searchJobs: async (filter, page) => {
        const found = await runtime.searchJobs(filter, page)
        return { ...found, items: found.items.map((job) => without(job, ["elementId"])) }
      },
    }))
    expect(failing).toContain(CASE.detailWaitNamesItsJob)
  })

  test("takes a user task's task for the job it is", async () => {
    const failing = await LawHarnesses.failingLaws(
      eachJobWait(({ instanceId, elementId, jobId }) => [
        { kind: "userTask", instanceId, elementId, taskId: TaskId(jobId) },
      ]),
    )
    expect(failing).toContain(CASE.detailUserTaskNamesItsTask)
    expect(failing).not.toContain(CASE.detailWaitNamesItsJob)
  })

  test.each(SABOTAGES)("catches a runtime where %s", async (_flaw, sabotage) => {
    expect(await LawHarnesses.failingLaws(sabotage)).toEqual([CASE.detailWaitNamesItsJob])
  })
})

import type { InstanceId } from "../../../model/ids.js"
import type { TaskFilter } from "../../../model/queries.js"
import type { OpenTask } from "../../../model/read-models.js"
import type { ProcessRuntime } from "../../../ports/process-runtime.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { CHARGE, DISPATCH, ORDER, REVIEW } from "./incident-scopes.js"
import { LABEL } from "./job-scopes.js"
import { PageWalk } from "./page-walk.js"

const PAGE = { limit: 50 } as const
const ONE_PER_PAGE = 1

export type TaskExpectation = readonly [TaskFilter, readonly InstanceId[]]

export class TaskScopes {
  static async listed(runtime: ProcessRuntime, filter: TaskFilter): Promise<readonly OpenTask[]> {
    return (await runtime.searchOpenTasks(filter, PAGE)).items
  }

  static instancesOf(tasks: readonly OpenTask[]): string[] {
    return tasks.map(({ instanceId }) => instanceId ?? "no instance")
  }

  static everyScope(harness: ConformanceHarness): readonly TaskExpectation[] {
    const { definitionIds, instanceIds } = harness.world
    const first = instanceIds["ORD-1001"]
    const second = instanceIds["ORD-2001"]
    return [
      [{}, [first, second]],
      [{ bpmnProcessId: ORDER }, [first, second]],
      [{ bpmnProcessId: ORDER, tenantId: null }, [first, second]],
      [{ bpmnProcessId: DISPATCH }, []],
      [{ bpmnProcessId: LABEL }, []],
      [{ definitionId: definitionIds["order@1"] }, [first]],
      [{ definitionId: definitionIds["order@2"] }, [second]],
      [{ definitionId: definitionIds["dispatch@1"] }, []],
      [{ elementId: REVIEW }, [first, second]],
      [{ elementId: CHARGE }, []],
      [{ bpmnProcessId: ORDER, elementId: REVIEW }, [first, second]],
      [{ definitionId: definitionIds["order@1"], elementId: REVIEW }, [first]],
      [{ bpmnProcessId: DISPATCH, elementId: REVIEW }, []],
      [{ instanceId: first }, [first]],
      [{ instanceId: second }, [second]],
      [{ instanceId: instanceIds["ORD-1002"] }, []],
      [{ instanceId: instanceIds["ORD-1003"] }, []],
      [{ instanceId: instanceIds["DSP-3001"] }, []],
    ]
  }

  static async ensureCounted(
    runtime: ProcessRuntime,
    filter: TaskFilter,
    law: string,
  ): Promise<void> {
    const what = `${law} (${JSON.stringify(filter)})`
    const pages = await PageWalk.pages(
      (page) => runtime.searchOpenTasks(filter, page),
      ONE_PER_PAGE,
    )
    PageWalk.ensureFull(pages, ONE_PER_PAGE, what)
    TaskScopes.ensureOldestFirst(pages.flat(), what)
    const walked = pages.flat().map(({ id }) => id)
    const whole = (await TaskScopes.listed(runtime, filter)).map(({ id }) => id)
    Ensure.that(
      JSON.stringify(walked) === JSON.stringify(whole),
      what,
      `pages of one walked ${JSON.stringify(walked)}, one page lists ${JSON.stringify(whole)}`,
    )
    const counted = await runtime.countOpenTasks(filter)
    Ensure.that(
      counted.count === walked.length && counted.atLeast !== true,
      what,
      `counted ${Ensure.describe(counted)}, the search walked ${walked.length}`,
    )
  }

  static async ensureWhole(
    runtime: ProcessRuntime,
    filter: TaskFilter,
    law: string,
  ): Promise<void> {
    const what = `${law} (${JSON.stringify(filter)})`
    const listing = await runtime.searchOpenTasks(filter, PAGE)
    Ensure.that(listing.part !== true, what, "its one page names itself a part")
    const pages = await PageWalk.walk((page) => runtime.searchOpenTasks(filter, page), ONE_PER_PAGE)
    const parts = pages.flatMap((page, index) => (page.part === true ? [index + 1] : []))
    Ensure.that(
      parts.length === 0,
      what,
      `page ${parts.join(", ")} of ${pages.length} names itself a part`,
    )
  }

  static ensureOldestFirst(tasks: readonly OpenTask[], what: string): void {
    const newerFirst = tasks.flatMap((task, index) => {
      const before = tasks[index - 1]
      const earlier =
        before !== undefined && Date.parse(task.createdAt) < Date.parse(before.createdAt)
      return earlier ? [[before.createdAt, task.createdAt]] : []
    })
    Ensure.that(
      newerFirst.length === 0,
      what,
      `the oldest task comes first, but ${Ensure.describe(newerFirst)} come newer first`,
    )
  }
}

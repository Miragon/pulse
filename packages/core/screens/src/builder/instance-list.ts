import type { InstanceId, InstanceSummary, Page, PageCursor } from "@miragon/pulse-engine-core"
import type { InstanceListFilterData } from "../format/instance-list-data.js"
import { InstanceCounts } from "./instance-counts.js"
import type {
  EngineInstanceListFacts,
  EngineInstanceListModel,
  EngineInstanceListRequest,
  InstanceListFacts,
  InstanceListModel,
  InstanceListReads,
  InstanceListRequest,
  InstancePageReads,
  ListScope,
  ProcessInstanceListModel,
  ProcessInstanceListRequest,
} from "./instance-list-model.js"
import { InstanceQuery } from "./instance-query.js"

export class InstanceList {
  static readonly PAGE_SIZE = 50

  static async read(
    engine: string,
    request: InstanceListRequest,
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<InstanceListModel> {
    const scoped = { ...request, scope: request.definitionId }
    const facts = await InstanceList.facts(engine, scoped, reads, now)
    return InstanceList.of({ ...facts, definitionId: request.definitionId })
  }

  static async readEngine(
    engine: string,
    request: EngineInstanceListRequest,
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<EngineInstanceListModel> {
    const scoped = { ...request, scope: undefined }
    return InstanceList.ofEngine(await InstanceList.facts(engine, scoped, reads, now))
  }

  static async readProcess(
    engine: string,
    request: ProcessInstanceListRequest,
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<ProcessInstanceListModel> {
    const scoped = { ...request, scope: request.process }
    const facts = await InstanceList.facts(engine, scoped, reads, now)
    return { ...InstanceList.ofEngine(facts), process: request.process }
  }

  static page(
    reads: InstancePageReads,
    scope: ListScope,
    filter: InstanceListFilterData,
    after?: PageCursor,
  ): Promise<Page<InstanceSummary>> {
    return reads.searchInstances(InstanceQuery.of(scope, filter), {
      limit: InstanceList.PAGE_SIZE,
      ...(after === undefined ? {} : { after }),
    })
  }

  static of(facts: InstanceListFacts): InstanceListModel {
    return { ...InstanceList.ofEngine(facts), definitionId: facts.definitionId }
  }

  static ofEngine(facts: EngineInstanceListFacts): EngineInstanceListModel {
    return {
      engine: facts.engine,
      asOf: facts.asOf,
      rows: facts.page.items,
      next: facts.page.next,
      part: facts.page.part === true,
      counts: facts.counts,
      refusedVariableConditions: facts.refusedVariableConditions,
      ...(facts.called === undefined ? {} : { called: facts.called }),
    }
  }

  private static async facts(
    engine: string,
    { filter, after, scope }: EngineInstanceListRequest & { readonly scope: ListScope },
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<EngineInstanceListFacts> {
    const asOf = now()
    const [page, counts] = await Promise.all([
      InstanceList.page(reads, scope, filter, after),
      after === undefined ? InstanceCounts.read(reads, scope, filter) : undefined,
    ])
    return {
      engine,
      asOf,
      page,
      counts,
      refusedVariableConditions: reads.refusedVariableConditions?.() ?? [],
      ...InstanceList.calledOf(filter, page),
    }
  }

  private static calledOf(
    { businessKey }: InstanceListFilterData,
    page: Page<InstanceSummary>,
  ): { readonly called?: ReadonlySet<InstanceId> } {
    if (businessKey === undefined) {
      return {}
    }
    const called = page.items.filter((row) => row.parentInstanceId !== undefined)
    return { called: new Set(called.map((row) => row.id)) }
  }
}

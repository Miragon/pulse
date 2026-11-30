import type {
  DefinitionId,
  InstanceId,
  InstanceSummary,
  Page,
  PageCursor,
} from "@miragon/pulse-engine-core"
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
    const facts = await InstanceList.facts(engine, request, reads, now)
    return InstanceList.of({ ...facts, definitionId: request.definitionId })
  }

  static async readEngine(
    engine: string,
    request: EngineInstanceListRequest,
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<EngineInstanceListModel> {
    return InstanceList.ofEngine(await InstanceList.facts(engine, request, reads, now))
  }

  static page(
    reads: InstancePageReads,
    definitionId: DefinitionId | undefined,
    filter: InstanceListFilterData,
    after?: PageCursor,
  ): Promise<Page<InstanceSummary>> {
    return reads.searchInstances(InstanceQuery.of(definitionId, filter), {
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
    { definitionId, filter, after }: EngineInstanceListRequest & { definitionId?: DefinitionId },
    reads: InstanceListReads,
    now: () => Date,
  ): Promise<EngineInstanceListFacts> {
    const asOf = now()
    const [page, counts] = await Promise.all([
      InstanceList.page(reads, definitionId, filter, after),
      after === undefined ? InstanceCounts.read(reads, definitionId, filter) : undefined,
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

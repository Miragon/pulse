import type { DefinitionId, InstanceSummary, PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, expectTypeOf, test } from "vitest"
import type {
  InstanceList,
  InstanceListFacts,
  InstanceListModel,
  InstanceListRequest,
} from "../../src/builder/index.js"
import type { InstanceListData, InstanceRowData } from "../../src/index.js"
import { WORLD_SCREENS } from "../../src/testing/index.js"

function linkOf(list: InstanceListData): string {
  const version: string = list.definitionId
  return `/process/${encodeURIComponent(version)}`
}

function versionOf(model: InstanceListModel, request: InstanceListRequest): DefinitionId {
  return request.definitionId === model.definitionId ? model.definitionId : request.definitionId
}

describe("a version's instance list keeps the published types of 0.35", () => {
  test("its definitionId is a string a consumer reads without a check", () => {
    expectTypeOf<InstanceListData["definitionId"]>().toEqualTypeOf<string>()
    expectTypeOf<InstanceListModel["definitionId"]>().toEqualTypeOf<DefinitionId>()
    expectTypeOf<InstanceListFacts["definitionId"]>().toEqualTypeOf<DefinitionId>()
    expectTypeOf<InstanceListRequest["definitionId"]>().toEqualTypeOf<DefinitionId>()
    expect(linkOf(WORLD_SCREENS.instanceList)).toBe(
      `/process/${encodeURIComponent(WORLD_SCREENS.instanceList.definitionId)}`,
    )
  })

  test("its rows, its read and its model keep their shapes", () => {
    expectTypeOf<InstanceRowData>().not.toHaveProperty("definition")
    expectTypeOf<typeof InstanceList.read>().returns.resolves.toEqualTypeOf<InstanceListModel>()
    expectTypeOf<typeof InstanceList.of>().returns.toEqualTypeOf<InstanceListModel>()
    expectTypeOf<InstanceListModel["rows"]>().toEqualTypeOf<readonly InstanceSummary[]>()
    expectTypeOf<InstanceListModel["next"]>().toEqualTypeOf<PageCursor | undefined>()
    expectTypeOf(versionOf).returns.toEqualTypeOf<DefinitionId>()
  })
})

import { PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { BoardBuilder, BoardJson } from "../../src/builder/index.js"
import { BuilderWorld } from "./support/engines.js"

const WITH_INCIDENT = { withIncident: true } as const

describe("an instance list whose engine listed a part of what its filter matches", () => {
  test("says so for that engine's group, in the model and in its JSON form", async () => {
    const world = BuilderWorld.world()
    const part = BuilderWorld.world({
      searchInstances: async (filter, page) => ({
        ...(await world.searchInstances(filter, page)),
        next: PageCursor("50"),
        part: true,
      }),
    })
    const board = BuilderWorld.board(
      [{ widget: "instanceList", props: { filter: WITH_INCIDENT } }],
      ["prod", "test"],
    )

    const model = await BoardBuilder.build(board, [
      { name: "prod", reads: part },
      { name: "test", reads: world },
    ])
    const [modelled] = model.rows[0] ?? []
    const [tile] =
      BoardJson.of(model, { failureOf: () => ({ code: "x", message: "" }), notes: [] }).rows[0] ??
      []

    expect(modelled?.kind === "instanceList" && modelled.groups.map((group) => group.part)).toEqual(
      [true, undefined],
    )
    expect(tile?.kind === "instanceList" && tile.groups.map((group) => group.part)).toEqual([
      true,
      undefined,
    ])
    expect(tile?.kind === "instanceList" && Object.keys(tile.groups[1] ?? {})).not.toContain("part")
  })
})

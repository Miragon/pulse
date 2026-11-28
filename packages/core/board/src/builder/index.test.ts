import { describe, expect, it } from "vitest"
import * as builder from "./index.js"

describe("the @miragon/pulse-board/builder entry", () => {
  it("exports exactly the builder, the JSON form of what it built, the diagram roll-up of a board's numbers, the call activities and the element names of a diagram", () => {
    expect(Object.keys(builder).sort()).toStrictEqual([
      "BoardBuilder",
      "BoardJson",
      "CallActivities",
      "CollapsedShapes",
      "DiagramBadges",
      "ElementNames",
    ])
  })
})

import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import {
  historyLimitsOf,
  historyOf,
  LONG_HISTORY_LIMIT,
  startOf,
} from "../../support/long-history.js"

describe("the long history of an instance", LONG_HISTORY_LIMIT, () => {
  const TWENTY_PAGES = [...Array.from({ length: 19 }, () => 500), 501]

  test("keeps the waits and the newest 10,000 runs of a longer one, and says so", async () => {
    const { camunda, reader } = historyOf(10_500)

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.waitStates.map((wait) => [wait.elementId, wait.kind])).toEqual([
      ["Review", "userTask"],
      ["Tick", "timer"],
    ])
    expect(detail?.truncated).toEqual({
      path: true,
      incidents: false,
      waitStates: false,
      variables: false,
    })
    expect(detail?.path).toHaveLength(10_000)
    expect(detail?.path.at(0)).toMatchObject({ elementId: "Poll", startedAt: startOf(500) })
    expect(detail?.path.at(-1)).toMatchObject({ elementId: "Tick", startedAt: startOf(10_499) })
    expect(detail?.path.at(-1)?.endedAt).toBeUndefined()
    expect(detail?.variables.map((each) => each.scope)).toEqual([
      { kind: "element", elementId: "Review" },
      { kind: "element", elementId: "Tick" },
    ])
    expect(historyLimitsOf(camunda)).toEqual(TWENTY_PAGES)
  })

  test("holds exactly 10,000 runs completely", async () => {
    const { camunda, reader } = historyOf(10_000)

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.truncated).toEqual({
      path: false,
      incidents: false,
      waitStates: false,
      variables: false,
    })
    expect(detail?.path).toHaveLength(10_000)
    expect(detail?.path.at(0)).toMatchObject({ elementId: "Review", startedAt: startOf(0) })
    expect(historyLimitsOf(camunda)).toEqual(TWENTY_PAGES)
  })
})

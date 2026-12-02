import { DefinitionId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { Diagrams } from "../../src/reading/diagrams.js"
import { clientWith, problem, type RestRoute } from "../support/fake-transport.js"

function diagramsWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, diagrams: new Diagrams(client) }
}

describe("the diagrams", () => {
  test("read a diagram once and treat a missing one and an impossible key as none", async () => {
    const { camunda, diagrams } = diagramsWith([
      {
        route: "GET /process-definitions/100/xml",
        answer: "<definitions />",
      },
      {
        route: "GET /process-definitions/999/xml",
        answer: problem(404, "NOT_FOUND", "Process Definition with key '999' not found"),
      },
    ])

    expect(await diagrams.xml(DefinitionId("100"))).toBe("<definitions />")
    expect(await diagrams.xml(DefinitionId("100"))).toBe("<definitions />")
    expect(await diagrams.xml(DefinitionId("999"))).toBeUndefined()
    expect(await diagrams.xml(DefinitionId("999"))).toBeUndefined()
    expect(await diagrams.xml(DefinitionId("order:1"))).toBeUndefined()

    expect(camunda.requests.map((request) => request.route)).toEqual([
      "GET /process-definitions/100/xml",
      "GET /process-definitions/999/xml",
      "GET /process-definitions/999/xml",
    ])
  })

  test("share a read under way, so readers asking at once send one request", async () => {
    const { camunda, diagrams } = diagramsWith([
      { route: "GET /process-definitions/100/xml", answer: "<definitions />" },
      {
        route: "GET /process-definitions/999/xml",
        answer: problem(404, "NOT_FOUND", "Process Definition with key '999' not found"),
      },
    ])

    expect(
      await Promise.all([
        diagrams.xml(DefinitionId("100")),
        diagrams.xml(DefinitionId("100")),
        diagrams.xml(DefinitionId("999")),
        diagrams.xml(DefinitionId("999")),
      ]),
    ).toEqual(["<definitions />", "<definitions />", undefined, undefined])
    expect(await diagrams.xml(DefinitionId("999"))).toBeUndefined()

    expect(camunda.requests.map((request) => request.route)).toEqual([
      "GET /process-definitions/100/xml",
      "GET /process-definitions/999/xml",
      "GET /process-definitions/999/xml",
    ])
  })

  test("keep no failed read, so the next read asks again", async () => {
    const { camunda, diagrams } = diagramsWith([
      {
        route: "GET /process-definitions/100/xml",
        answer: problem(503, "UNAVAILABLE", "The gateway is not ready"),
      },
    ])

    const first = await Promise.allSettled([
      diagrams.xml(DefinitionId("100")),
      diagrams.xml(DefinitionId("100")),
    ])
    expect(first.map((result) => result.status)).toEqual(["rejected", "rejected"])
    await expect(diagrams.xml(DefinitionId("100"))).rejects.toThrow()

    expect(camunda.requests).toHaveLength(2)
  })

  test.each([["9223372036854775807"], ["-9223372036854775808"], ["0"]])(
    "read the diagram of %s, a key within a Java long",
    async (key) => {
      const { camunda, diagrams } = diagramsWith([
        { route: `GET /process-definitions/${key}/xml`, answer: "<definitions />" },
      ])

      expect(await diagrams.xml(DefinitionId(key))).toBe("<definitions />")
      expect(camunda.requests).toHaveLength(1)
    },
  )

  test.each([
    ["9223372036854775808"],
    ["-9223372036854775809"],
    ["9999999999999999999"],
    ["12345678901234567890"],
    ["+1"],
    ["1 "],
    [""],
  ])("treat %j, which is no Java long, as no key and send no call for it", async (key) => {
    const { camunda, diagrams } = diagramsWith([])

    expect(await diagrams.xml(DefinitionId(key))).toBeUndefined()
    expect(camunda.requests).toEqual([])
  })
})

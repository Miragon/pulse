import { DefinitionId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { VariableNameReader } from "../../src/reading/variable-name-reader.js"
import { clientWith, page, type RestRoute } from "../support/fake-transport.js"
import { instance } from "../support/rows.js"

function readerWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, names: new VariableNameReader(client) }
}

describe("the variable names", () => {
  test("come once each from the newest instances, the most held first", async () => {
    const { camunda, names } = readerWith([
      {
        route: "POST /process-instances/search",
        answer: page([instance("1"), instance("2"), instance("3")]),
      },
      {
        route: "POST /variables/search",
        answer: page(
          [
            ["1", "reviewNote"],
            ["1", "reviewNote"],
            ["1", "reviewNote"],
            ["1", "route"],
            ["2", "route"],
            ["3", "route"],
            ["2", "amount"],
            ["3", "amount"],
            ["2", "zone"],
            ["2", "Zone"],
          ].map(([processInstanceKey = "", name]) => ({
            name,
            value: "1",
            isTruncated: false,
            scopeKey: processInstanceKey,
            processInstanceKey,
          })),
        ),
      },
    ])

    expect(await names.read(DefinitionId("100"))).toEqual([
      "route",
      "amount",
      "Zone",
      "reviewNote",
      "zone",
    ])
    expect(camunda.bodiesOf("POST /variables/search")[0]).toMatchObject({
      filter: { processInstanceKey: { $in: ["1", "2", "3"] } },
    })
  })

  test("are none without instances or for an impossible key", async () => {
    const { names } = readerWith([{ route: "POST /process-instances/search", answer: page([]) }])

    expect(await names.read(DefinitionId("100"))).toEqual([])
    expect(await names.read(DefinitionId("a:1"))).toEqual([])
  })
})

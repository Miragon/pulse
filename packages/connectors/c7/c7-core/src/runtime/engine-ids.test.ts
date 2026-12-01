import { RuntimeError } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { definitionIdOf, engineIdOf, isDefinitionId, isEngineId } from "./engine-ids.js"

const ENGINE_IDS = [
  "a",
  "z",
  "A",
  "Z",
  "0",
  "9",
  "_",
  "order:3:1f2e3d4c-aaaa-bbbb-cccc-0123456789ab",
  "Activity_1.instance",
  "b-1",
  "b.1",
  "b:1",
  "b_1",
  "a0Z9_",
  "aZ",
  "a9",
]

const NO_ENGINE_IDS = [
  "",
  "-a",
  ".a",
  ":a",
  " a",
  "a b",
  "a/b",
  "a/",
  "/a",
  "..",
  "a?b=1",
  "a#b",
  "a%2F",
  "a\n",
  "\na",
  "é",
  "aé",
  "a,b",
  "a+b",
]

describe("isEngineId", () => {
  it.each(ENGINE_IDS)("accepts %j", (value) => {
    expect(isEngineId(value)).toBe(true)
  })

  it.each(NO_ENGINE_IDS)("refuses %j", (value) => {
    expect(isEngineId(value)).toBe(false)
  })
})

describe("engineIdOf", () => {
  it("is an engine id as it is", () => {
    expect(engineIdOf("order:3:1f2")).toBe("order:3:1f2")
  })

  it("fails a value no engine assigns as misconfigured, in words that name it", () => {
    const failure = (() => {
      try {
        return engineIdOf("../batch")
      } catch (error: unknown) {
        return error
      }
    })()
    expect(failure).toBeInstanceOf(RuntimeError)
    expect(failure).toMatchObject({
      failure: "misconfigured",
      message: '"../batch" as an identifier is not accepted',
    })
  })
})

// A key or a version's id holds a BPMN id, whose letters may be of any script.
const DEFINITION_IDS = [
  ...ENGINE_IDS,
  "antrag_prüfen",
  "antrag_prüfen:1:1f2e3d4c-aaaa-bbbb-cccc-0123456789ab",
  "é",
  "Ärger",
  "_ü",
  "e\u0301",
  "注文",
  "заказ",
  "٣",
  "a٣",
]

const NO_DEFINITION_IDS = [
  "",
  "-ü",
  ".ü",
  ":ü",
  "\u0301e",
  "ü b",
  "ü/b",
  "ü,b",
  "ü?b=1",
  "ü#b",
  "ü%2F",
  "ü\n",
  "\nü",
  "ü+b",
  "a€",
  "a\u00a0b",
]

describe("isDefinitionId", () => {
  it.each(DEFINITION_IDS)("accepts %j", (value) => {
    expect(isDefinitionId(value)).toBe(true)
  })

  it.each(NO_DEFINITION_IDS)("refuses %j", (value) => {
    expect(isDefinitionId(value)).toBe(false)
  })
})

describe("definitionIdOf", () => {
  it("is a key or a version's id as it is, its letters of any script", () => {
    expect(definitionIdOf("antrag_prüfen:1:1f2")).toBe("antrag_prüfen:1:1f2")
  })

  it("fails a value that is none as misconfigured, in words that name it", () => {
    expect(() => definitionIdOf("ü,b")).toThrow(
      expect.objectContaining({
        failure: "misconfigured",
        message: '"ü,b" as an identifier is not accepted',
      }),
    )
    expect(() => definitionIdOf("ü,b")).toThrow(RuntimeError)
  })
})

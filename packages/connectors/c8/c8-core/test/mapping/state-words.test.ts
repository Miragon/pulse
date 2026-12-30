import { describe, expect, it } from "vitest"
import { StateWords } from "../../src/mapping/state-words.js"

describe("the words of an instance's state", () => {
  it.each([
    ["running", "ACTIVE", true],
    ["suspended", "SUSPENDED", true],
    ["completed", "COMPLETED", false],
    ["terminated", "TERMINATED", false],
  ] as const)("names a %s instance %s", (state, word, runs) => {
    expect(StateWords.of(state)).toBe(word)
    expect(StateWords.runs(state)).toBe(runs)
  })
})

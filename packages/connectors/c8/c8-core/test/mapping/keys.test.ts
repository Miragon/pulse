import { describe, expect, test } from "vitest"
import { Keys } from "../../src/mapping/keys.js"

const PAST_DOUBLES = "9007199254740993"
const BELOW_IT = "9007199254740992"
const LARGEST_LONG = "9223372036854775807"

describe("the keys of a cluster", () => {
  test.each([
    ["7", true],
    ["-7", true],
    [LARGEST_LONG, true],
    ["9223372036854775808", false],
    ["", false],
    ["7a", false],
    ["12345678901234567890", false],
  ])("take %j as a key: %j", (value, isKey) => {
    expect(Keys.isKey(value)).toBe(isKey)
  })

  test.each([
    ["2", "10", true, true],
    ["10", "10", false, true],
    ["11", "10", false, false],
    [BELOW_IT, PAST_DOUBLES, true, true],
    [PAST_DOUBLES, BELOW_IT, false, false],
    ["-3", "2", true, true],
    ["x", "10", false, false],
    ["2", "x", false, false],
  ])("order %j before %j as numbers: below %j, at most %j", (key, bound, below, atMost) => {
    expect(Keys.below(key, bound)).toBe(below)
    expect(Keys.atMost(key, bound)).toBe(atMost)
  })

  test.each([
    [[], undefined, undefined],
    [["5"], "5", "5"],
    [["30", "200", "4"], "4", "200"],
    [["4", "200", "30"], "4", "200"],
    [["200", "4", "30"], "4", "200"],
    [["7", "7"], "7", "7"],
    [["x", "9", ""], "9", "9"],
    [[PAST_DOUBLES, BELOW_IT], BELOW_IT, PAST_DOUBLES],
  ])("find in %j the least %j and the greatest %j", (values, least, greatest) => {
    expect(Keys.least(values)).toBe(least)
    expect(Keys.greatest(values)).toBe(greatest)
  })

  test.each([
    [["3", "1", "2"], "2", ["3"]],
    [["3", "1", "2"], "3", []],
    [["3", "1", "2"], "0", ["3", "1", "2"]],
    [["3", "1", "2"], undefined, ["3", "1", "2"]],
    [["x", "5"], undefined, ["5"]],
    [[PAST_DOUBLES, BELOW_IT], BELOW_IT, [PAST_DOUBLES]],
  ])("keep of %j those above %j: %j", (values, bound, above) => {
    expect(Keys.above(values, bound)).toEqual(above)
  })
})

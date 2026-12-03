import { describe, expect, test } from "vitest"
import { VersionWalk } from "../../src/mapping/version-walk.js"

describe("the walk through the versions of the processes a page of incidents names", () => {
  test("stops at the page that holds the last version it seeks", () => {
    const walk = new VersionWalk(["1", "2", "3"])

    expect(walk.enough(["9", "1", "2", "8"])).toBe(false)
    expect(walk.enough(["3"])).toBe(true)
  })

  test("stops at the first page where that page holds them all", () => {
    expect(new VersionWalk(["1", "2"]).enough(["2", "1"])).toBe(true)
  })

  test("goes on while it has found more versions than it read pages, and stops once it has not", () => {
    const walk = new VersionWalk(["1", "2", "3", "4", "5"])

    expect(walk.enough(["1", "2", "3"])).toBe(false)
    expect(walk.enough(["4"])).toBe(false)
    expect(walk.enough([])).toBe(false)
    expect(walk.enough(["7"])).toBe(true)
  })

  test("stops where it has found as many versions as it read pages", () => {
    expect(new VersionWalk(["1", "2", "3"]).enough(["1"])).toBe(true)

    const walk = new VersionWalk(["1", "2", "3"])
    expect(walk.enough(["1", "2"])).toBe(false)
    expect(walk.enough([])).toBe(true)
  })

  test("stops after a first page that holds none of them", () => {
    expect(new VersionWalk(["1", "2"]).enough(["7", "8", "9"])).toBe(true)
  })

  test("counts a version once, however often it is sought or listed", () => {
    const sought = new VersionWalk(["1", "1", "2"])
    expect(sought.enough(["1"])).toBe(true)

    const listed = new VersionWalk(["1", "2", "3"])
    expect(listed.enough(["1", "1"])).toBe(true)

    const again = new VersionWalk(["1", "2", "3", "4"])
    expect(again.enough(["1", "2", "3"])).toBe(false)
    expect(again.enough(["1", "2", "3"])).toBe(false)
    expect(again.enough(["1", "2", "3"])).toBe(true)
  })
})

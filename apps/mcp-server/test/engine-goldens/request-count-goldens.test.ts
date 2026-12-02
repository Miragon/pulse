import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import {
  type CountedRequest,
  countedOf,
  differences,
  holdCountGolden,
  readCountGolden,
  unanswered,
  unreached,
} from "./request-count-goldens.js"

/**
 * What the request-count goldens of both dialects share (request-count-goldens.ts) counts and
 * compares as they rely on: per engine and operation, every problem of a world named once, what a
 * world answers that no request reached named by operation and field, a difference named by its
 * engine, its operation and both numbers, and the golden held whole only after a run that measured
 * every call (in a scratch directory, outside `golden:update`).
 */

const request = (engine: string, operation: string, status = 200, unread: string[] = []) =>
  ({ engine, operation, status, unread }) satisfies CountedRequest

describe("the request-count goldens' rules", () => {
  it("counts a call's requests per engine and operation", () => {
    const sent = [
      request("a", "GET /x"),
      request("a", "GET /x"),
      request("b", "POST /y"),
      request("a", "POST /y"),
    ]
    expect(countedOf(sent)).toEqual({
      total: 4,
      requests: { a: { "GET /x": 2, "POST /y": 1 }, b: { "POST /y": 1 } },
    })
  })

  it("names each request a world could not answer as asked, once and sorted", () => {
    const sent = [
      request("a", "unanswered: GET /z", 404),
      request("a", "GET /x/{id}", 404),
      request("a", "GET /x/{id}", 404),
      request("b", "GET /gone/{id}", 404),
      request("b", "POST /y", 200, ["filter.tags", "sort"]),
      request("b", "POST /y", 500),
    ]
    expect(unanswered(sent, ["GET /gone/{id}"])).toEqual([
      "a GET /x/{id} answered 404",
      "a unanswered: GET /z",
      "b POST /y answered 500",
      "b POST /y ignores filter.tags, sort",
    ])
    expect(unanswered([request("a", "GET /x")])).toEqual([])
  })

  it("names every difference from the golden by engine, operation and both numbers", () => {
    const now = countedOf([request("a", "GET /x"), request("a", "GET /x"), request("c", "GET /x")])
    const before = countedOf([
      request("a", "GET /x"),
      request("a", "POST /y"),
      request("b", "GET /x"),
    ])
    expect(differences(now, before)).toEqual([
      "a GET /x: 2, was 1",
      "a POST /y: 0, was 1",
      "b GET /x: 0, was 1",
      "c GET /x: 1, was 0",
    ])
    expect(differences(now, now)).toEqual([])
    expect(differences(now, undefined)).toEqual(["a GET /x: 2, was 0", "c GET /x: 1, was 0"])
  })

  it("names each operation, filter field and order a world answers that no request asked by", () => {
    const shaped = (engine: string, operation: string, answerable: string[], asked: string[]) =>
      ({ ...request(engine, operation), answerable, asked }) satisfies CountedRequest
    const sent = [
      shaped("a", "POST /y", ["filter.tenantId", "filter.x", "sort x DESC"], ["filter.x"]),
      // Another engine's request of the same operation asks by its order: asked across engines.
      shaped("b", "POST /y", ["filter.tenantId", "filter.x", "sort x DESC"], ["sort x DESC"]),
      request("a", "GET /x/{key}"),
    ]
    expect(unreached(["GET /x/{key}", "GET /z/{key}", "POST /y"], sent)).toEqual([
      "GET /z/{key}",
      "POST /y filter.tenantId",
    ])
    const tenant = shaped("b", "POST /y", ["filter.tenantId"], ["filter.tenantId"])
    expect(unreached(["GET /x/{key}", "POST /y"], [...sent, tenant])).toEqual([])
  })

  it("reads a golden as checked in, and none before its first update", () => {
    expect(readCountGolden("request-counts-c8").calls).toHaveProperty("engine_list_engines")
    expect(readCountGolden("no-such-golden")).toEqual({ calls: {} })
  })
})

describe("holding a request-count golden whole", () => {
  const calls = { a: countedOf([request("a", "GET /x")]), b: countedOf([]) }
  const file = { name: "probe", about: "a probe", calls: ["a", "b"] }

  /** Runs `hold` in a scratch directory that holds `golden` as checked in, if given. */
  function inScratch(golden: unknown, hold: (dir: string) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "request-count-goldens-"))
    vi.stubEnv("GOLDEN_UPDATE", "")
    try {
      if (golden !== undefined) {
        fs.writeFileSync(path.join(dir, "probe.json"), JSON.stringify(golden))
      }
      hold(dir)
    } finally {
      vi.unstubAllEnvs()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }

  it("compares every call's counts to the golden, a call it no longer makes included", () => {
    const golden = { about: "a probe", calls }
    inScratch(golden, (dir) => holdCountGolden(file, { calls }, dir))
    inScratch({ ...golden, calls: { ...calls, c: calls.b } }, (dir) => {
      expect(() => holdCountGolden(file, { calls }, dir)).toThrow("diverges from the checked-in")
    })
  })

  it("holds nothing after a run that measured less, a fleet it holds included", () => {
    inScratch(undefined, (dir) => {
      holdCountGolden(file, { calls: { a: calls.a } }, dir)
      holdCountGolden({ ...file, fleet: true }, { calls }, dir)
      expect(fs.readdirSync(dir)).toEqual([])
      expect(() =>
        holdCountGolden({ ...file, fleet: true }, { calls, fleet: calls.b }, dir),
      ).toThrow("does not exist yet")
    })
  })
})

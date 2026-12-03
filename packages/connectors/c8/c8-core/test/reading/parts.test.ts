import { DefinitionId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { Diagrams } from "../../src/reading/diagrams.js"
import { SharedReads } from "../../src/reading/shared-reads.js"
import { VersionFloor } from "../../src/reading/version-floor.js"
import type { CamundaClient } from "../../src/rest/index.js"
import {
  clientWith,
  FakeCamundaRest,
  page,
  problem,
  type RestRoute,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const RESTARTING = problem(500, "INTERNAL", "gateway restarting")
const VERSION = { gatewayVersion: "8.10.8" }

function failingOnce(route: string, answer: unknown): RestRoute {
  let asked = 0
  return { route, answer: () => ((asked += 1) === 1 ? RESTARTING : answer) }
}

function routesOf(camunda: FakeCamundaRest): string[] {
  return camunda.requests.map((request) => request.route)
}

describe("the reads the parts of a call share", () => {
  test("give each part the answer, and every ask of a part its own read's failure", async () => {
    const shared = new SharedReads()
    const [own, other] = [{}, {}]
    let sent = 0
    const failing = () => Promise.reject(new Error(`failed ${String((sent += 1))}`))

    const settled = await Promise.allSettled([
      shared.read("a", failing, own),
      shared.read("a", failing, own),
    ])

    expect(settled.map(({ status }) => status)).toEqual(["rejected", "rejected"])
    expect(sent).toBe(1)
    expect(shared.has("a")).toBe(false)
    expect(
      await Promise.all([
        shared.read("a", () => Promise.resolve("one"), own),
        shared.read("a", failing, other),
      ]),
    ).toEqual(["one", "one"])
    expect(sent).toBe(1)
  })

  test("let a part that waited on another part's read that failed read once itself", async () => {
    const shared = new SharedReads()
    const answers = [new Error("gateway restarting"), "one"]
    let sent = 0
    const read = async () => {
      await Promise.resolve()
      const answer = answers[sent++]
      if (answer instanceof Error) {
        throw answer
      }
      return answer
    }

    const settled = await Promise.allSettled([
      shared.read("a", read, {}),
      shared.read("a", read, {}),
      shared.read("a", read, {}),
    ])

    expect(settled).toMatchObject([
      { status: "rejected", reason: { message: "gateway restarting" } },
      { status: "fulfilled", value: "one" },
      { status: "fulfilled", value: "one" },
    ])
    expect(sent).toBe(2)
  })

  test("give every part waiting an answer `kept` refuses, and forget it then", async () => {
    const shared = new SharedReads()
    const found = (answer: string | undefined) => answer !== undefined

    expect(
      await Promise.all([
        shared.read("a", () => Promise.resolve(undefined), {}, found),
        shared.read("a", () => Promise.resolve("never"), {}, found),
      ]),
    ).toEqual([undefined, undefined])
    expect(shared.has("a")).toBe(false)
  })

  test("let a part join a read another part shared under its key", async () => {
    const shared = new SharedReads()
    const part = {}
    const failed = Promise.reject(new Error("gone"))
    shared.share("a", failed, part)

    expect(shared.has("a")).toBe(true)
    await expect(shared.read("a", () => Promise.resolve("never"), part)).rejects.toThrow("gone")
    await expect(failed).rejects.toThrow("gone")
    expect(shared.has("a")).toBe(false)
  })
})

describe("a runtime's caches, read by two parts of a call", () => {
  test("read the cluster's version once, and again for the part whose wait failed", async () => {
    const { camunda, client } = clientWith([failingOnce("GET /topology", VERSION)])
    const shared = new SharedReads<CamundaClient>()
    const [first, second] = [new VersionFloor(client, shared, {}), new VersionFloor(client, shared)]

    const [failed, read] = await Promise.allSettled([first.checked(), second.checked()])

    expect(failed.status).toBe("rejected")
    expect(read).toEqual({ status: "fulfilled", value: "8.10.8" })
    expect(await first.checked()).toBe("8.10.8")
    expect(routesOf(camunda)).toEqual(["GET /topology", "GET /topology"])
  })

  test("read a version's diagram once, and again for the part whose wait failed", async () => {
    const xml = "GET /process-definitions/100/xml"
    const { camunda, client } = clientWith([failingOnce(xml, "<definitions />")])
    const shared = new SharedReads()
    const [first, second] = [new Diagrams(client, shared, {}), new Diagrams(client, shared, {})]
    const version = DefinitionId("100")

    const [failed, read] = await Promise.allSettled([first.xml(version), second.xml(version)])

    expect(failed.status).toBe("rejected")
    expect(read).toEqual({ status: "fulfilled", value: "<definitions />" })
    expect(await first.xml(version)).toBe("<definitions />")
    expect(routesOf(camunda)).toEqual([xml, xml])
  })

  test("name a version once, and again for the part whose wait failed", async () => {
    const byKey = "GET /process-definitions/100"
    const { camunda, client } = clientWith([failingOnce(byKey, definition("100", "order", 1))])
    const shared = new SharedReads()
    const [first, second] = [
      new DefinitionRefsCache(client, shared, {}),
      new DefinitionRefsCache(client, shared, {}),
    ]

    const [failed, named] = await Promise.allSettled([first.of("100"), second.of("100")])

    expect(failed.status).toBe("rejected")
    expect(named).toMatchObject({ status: "fulfilled", value: { bpmnProcessId: "order" } })
    expect(await first.of("100")).toMatchObject({ id: "100", version: 1 })
    expect(routesOf(camunda)).toEqual([byKey, byKey])
  })
})

describe("the names of more versions than are read by key, asked by two parts at once", () => {
  const versions = Array.from({ length: 20 }, (_, index) => String(100 + index))
  const asked = versions.map((key) => ({ key, bpmnProcessId: "order" }))
  const rows = page(versions.map((key, index) => definition(key, "order", index + 1)))

  test("come from one search for both", async () => {
    const search = "POST /process-definitions/search"
    const { camunda, client } = clientWith([{ route: search, answer: rows }])
    const shared = new SharedReads()
    const [first, second] = [
      new DefinitionRefsCache(client, shared, {}),
      new DefinitionRefsCache(client, shared, {}),
    ]

    const [own, waited] = await Promise.all([first.ofEach(asked), second.ofEach(asked)])

    expect(routesOf(camunda)).toEqual([search])
    expect(waited).toEqual(own)
    expect([...waited.keys()]).toEqual(versions)
  })

  test("come from one search, and from one more search for the part whose wait failed", async () => {
    const search = "POST /process-definitions/search"
    const { camunda, client } = clientWith([failingOnce(search, rows)])
    const shared = new SharedReads()
    const [first, second] = [
      new DefinitionRefsCache(client, shared, {}),
      new DefinitionRefsCache(client, shared, {}),
    ]

    const [failed, named] = await Promise.allSettled([first.ofEach(asked), second.ofEach(asked)])

    expect(routesOf(camunda)).toEqual([search, search])
    expect(failed.status).toBe("rejected")
    expect(named.status === "fulfilled" ? [...named.value.keys()] : named).toEqual(versions)
  })
})

describe("a part of a runtime", () => {
  const wordsOf = () => ({ message: "failed" })

  test("shares the reads of its call", async () => {
    const camunda = new FakeCamundaRest([
      TOPOLOGY,
      { route: "POST /process-definitions/search", answer: page([]) },
      { route: "POST /process-definitions/statistics/process-instances", answer: { items: [] } },
    ])
    const runtime = C8Runtime.over(camunda, { wordsOf, forOneCall: true })
    const part = runtime.part()

    await Promise.all([runtime.listDefinitions(), part.listDefinitions()])
    expect(await part.describeEngine()).toEqual({ product: "Camunda 8", version: "8.10.8" })

    expect(routesOf(camunda)).toEqual([
      "GET /topology",
      "POST /process-definitions/search",
      "POST /process-definitions/statistics/process-instances",
      "POST /process-definitions/search",
    ])
  })

  test("reads the cluster's version once itself where its call's read failed", async () => {
    const camunda = new FakeCamundaRest([failingOnce("GET /topology", VERSION)])
    const runtime = C8Runtime.over(camunda, { wordsOf })
    const part = runtime.part()

    const [failed, read] = await Promise.allSettled([
      runtime.describeEngine(),
      part.describeEngine(),
    ])

    expect(failed).toMatchObject({ status: "rejected", reason: { failure: "engineFailure" } })
    expect(read).toEqual({
      status: "fulfilled",
      value: { product: "Camunda 8", version: "8.10.8" },
    })
    expect(await runtime.describeEngine()).toEqual(await part.describeEngine())
    expect(routesOf(camunda)).toEqual(["GET /topology", "GET /topology"])
  })
})

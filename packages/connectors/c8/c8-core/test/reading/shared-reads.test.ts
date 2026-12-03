import { describe, expect, test } from "vitest"
import { SharedReads } from "../../src/reading/shared-reads.js"

function readsOf(answers: readonly (string | Error)[]) {
  const sent: string[] = []
  const read = (key: string) => async () => {
    await Promise.resolve()
    const answer = answers[sent.length] ?? new Error("no answer left")
    sent.push(key)
    if (answer instanceof Error) {
      throw answer
    }
    return answer
  }
  return { read, sent, shared: new SharedReads() }
}

describe("the shared reads", () => {
  test("read a key once for every ask, at once and after it answered", async () => {
    const { read, sent, shared } = readsOf(["one"])

    expect(await Promise.all([shared.read("a", read("a")), shared.read("a", read("a"))])).toEqual([
      "one",
      "one",
    ])
    expect(await shared.read("a", read("a"))).toBe("one")
    expect(sent).toEqual(["a"])
  })

  test("read each key apart", async () => {
    const { read, sent, shared } = readsOf(["one", "two"])

    expect(await Promise.all([shared.read("a", read("a")), shared.read("b", read("b"))])).toEqual([
      "one",
      "two",
    ])
    expect(sent).toEqual(["a", "b"])
  })

  test("forget a failed read, so a later ask reads anew", async () => {
    const { read, sent, shared } = readsOf([new Error("gateway restarting"), "one"])

    await expect(shared.read("a", read("a"))).rejects.toThrow("gateway restarting")
    expect(await shared.read("a", read("a"))).toBe("one")
    expect(sent).toEqual(["a", "a"])
  })

  test("let an ask that waited on a read that failed read once itself", async () => {
    const { read, sent, shared } = readsOf([new Error("gateway restarting"), "one"])

    const [first, waited, third] = await Promise.allSettled([
      shared.read("a", read("a")),
      shared.read("a", read("a")),
      shared.read("a", read("a")),
    ])

    expect(first).toMatchObject({ status: "rejected", reason: { message: "gateway restarting" } })
    expect(waited).toEqual({ status: "fulfilled", value: "one" })
    expect(third).toEqual({ status: "fulfilled", value: "one" })
    expect(sent).toEqual(["a", "a"])
  })

  test("let each ask read at most once itself where every read fails", async () => {
    const failure = new Error("gateway down")
    const { read, sent, shared } = readsOf([failure, failure, failure, "never"])

    const settled = await Promise.allSettled([
      shared.read("a", read("a")),
      shared.read("a", read("a")),
      shared.read("a", read("a")),
    ])

    expect(settled.map(({ status }) => status)).toEqual(["rejected", "rejected", "rejected"])
    expect(sent).toEqual(["a", "a", "a"])
  })

  test("reject a read that throws before it answers, as one that failed", async () => {
    const shared = new SharedReads()
    const thrown = (): Promise<string> => {
      throw new Error("refused")
    }

    await expect(shared.read("a", thrown)).rejects.toThrow("refused")
    expect(await shared.read("a", () => Promise.resolve("one"))).toBe("one")
  })
})

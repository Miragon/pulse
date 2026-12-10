import { describe, expect, it } from "vitest"
import { callingRoot } from "./calling-root.js"
import { fakePort } from "./testing/fake-port.js"

/** A fake engine whose running instances were called as `callers` says (called id → caller id). */
function engine(callers: Readonly<Record<string, string>>) {
  return fakePort({
    getProcessInstances: (input) => {
      const caller = callers[input.query.subProcessInstance ?? ""]
      return caller === undefined ? [] : [{ id: caller, definitionId: `p:1:${caller}` }]
    },
  })
}

describe("callingRoot", () => {
  it("names nothing for a root, and for an instance the runtime does not hold", async () => {
    const port = engine({ child: "root" })

    expect(await callingRoot(port, "root")).toBeUndefined()
    expect(await callingRoot(port, "unknown")).toBeUndefined()
    expect(port.calls.map(({ input }) => input.query)).toEqual([
      { subProcessInstance: "root", firstResult: "0", maxResults: "2" },
      { subProcessInstance: "unknown", firstResult: "0", maxResults: "2" },
    ])
  })

  it("names the top of the call chain, one level a round", async () => {
    const port = engine({ grandchild: "child", child: "root" })

    expect(await callingRoot(port, "grandchild")).toBe("root")
    expect(port.calls.map(({ input }) => input.query.subProcessInstance)).toEqual([
      "grandchild",
      "child",
      "root",
    ])
  })

  it("stops after ten levels, naming the tenth caller", async () => {
    const chain = Object.fromEntries(
      Array.from({ length: 12 }, (_, level) => [`i${level}`, `i${level + 1}`]),
    )
    const port = engine(chain)

    expect(await callingRoot(port, "i0")).toBe("i10")
    expect(port.calls).toHaveLength(10)
  })
})

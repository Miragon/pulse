// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { useState } from "react"
import { act } from "@testing-library/react"
import { SectionState } from "@miragon/pulse-ui"
import type { ToolResult } from "../../protocol/tool-result.js"
import type { ToolCaller } from "../browser-view-host.js"
import type { ToolCallOptions } from "../view-host.js"
import {
  click,
  mountReads,
  phaseOf,
  settled,
  textOf,
  unmountReads,
} from "./page-reads.test-support.js"
import { useSectionRead } from "./section-read.js"

/**
 * A section's read the reader moved on from (W2-2 of #691): its read takes TanStack's signal, so a
 * section that reads another key leaves the call it waited for, which is aborted where no other
 * section waits for it; the next read goes out at once and the read it left shows no failure.
 */

afterEach(unmountReads)

interface Held {
  readonly args: Record<string, unknown>
  readonly options: ToolCallOptions | undefined
  readonly answer: () => void
}

/** A caller that holds every call until the test answers it; a call fails once aborted, as fetch. */
function holdingCaller() {
  const held: Held[] = []
  const callTool: ToolCaller = (_tool, args, options) =>
    new Promise<ToolResult>((resolve, reject) => {
      held.push({ args, options, answer: () => resolve({ structuredContent: { found: args.q } }) })
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason as Error))
    })
  return { callTool, held }
}

/** A search's section: it reads what `q` finds, and Next searches the next text. */
function Search() {
  const [q, setQ] = useState("A")
  const state = useSectionRead(["find", q], (reader) => reader.call("find", { q }))
  return (
    <>
      <button type="button" onClick={() => setQ("B")}>
        Next
      </button>
      <div data-testid="find">
        <SectionState state={state.state} onRetry={state.retry}>
          {(data) => <output>{JSON.stringify(data)}</output>}
        </SectionState>
      </div>
    </>
  )
}

describe("a section's read the reader moved on from", () => {
  it("aborts the call it waited for, sends the next one at once and shows no failure", async () => {
    const { callTool, held } = holdingCaller()
    const container = await mountReads(Search, { callTool })
    expect(held.map(({ args }) => args)).toEqual([{ q: "A" }])
    await click(container, "Next")
    expect(held.map(({ args }) => args)).toEqual([{ q: "A" }, { q: "B" }])
    expect(held.map(({ options }) => options?.signal?.aborted)).toEqual([true, false])
    expect(phaseOf(container, "find")).not.toBe("error")
    await act(async () => held[1]?.answer())
    await settled()
    expect(phaseOf(container, "find")).toBe("ready")
    expect(textOf(container, "find")).toContain('"found":"B"')
  })
})

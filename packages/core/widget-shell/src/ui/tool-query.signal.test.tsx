// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { StrictMode, type ReactNode } from "react"
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import type { ToolResult } from "../protocol/tool-result.js"
import { TestViewHost, type HostAction } from "./test-view-host.js"
import {
  createViewQueryClient,
  type QueryClient,
  useToolMutation,
  useToolQueries,
  useToolQuery,
} from "./tool-query.js"
import { ViewHostProvider, type ToolCallOptions, type ViewHost } from "./view-host.js"

/**
 * A read's signal (W2-2 of #691): every read hands its call TanStack's signal, which aborts once no
 * reader waits for the read any more, so a page's caller frees what the call holds (an engine's
 * lane, a connection); an aborted read shows no failure and is not retried. A write takes none.
 * A read whose last reader left holds its call one macrotask (`readCall`): a read of the same key
 * that starts meanwhile takes the call over, so a drill or Back from one screen into another that
 * reads the same sends one call; a read still observed, or one that left none under way, never
 * takes an old call over.
 */

afterEach(cleanup)

/** A call the fake host holds until the test answers or fails it; aborted, it fails as fetch. */
interface Held {
  readonly name: string
  readonly args: object
  readonly options: ToolCallOptions | undefined
  readonly answer: (value: unknown) => void
  readonly fail: (error: Error) => void
}

/** A view host over the view's production client (TanStack's retries), holding every call. */
function holdingHost() {
  const held: Held[] = []
  const client: QueryClient = createViewQueryClient()
  const callTool: ViewHost["callTool"] = (name, args = {}, options) =>
    new Promise<ToolResult>((resolve, reject) => {
      const answer = (value: unknown) => resolve({ structuredContent: value })
      held.push({ name, args, options, answer, fail: reject })
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason as Error))
    })
  const host: ViewHost = {
    callTool,
    sendFollowUp: () => undefined,
    followUp: "none",
    openExternal: () => undefined,
    ModelContext: ({ children }) => children,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ViewHostProvider host={host}>{children}</ViewHostProvider>
    </QueryClientProvider>
  )
  const signalOf = (index: number): AbortSignal => {
    const signal = held[index]?.options?.signal
    if (signal === undefined) throw new Error(`call ${String(index)} took no signal`)
    return signal
  }
  return { held, client, wrapper, signalOf }
}

/** One macrotask on, inside React's act: what a read held for its next reader does then. */
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))

const KEY = ["test:signal"]

describe("a read's signal", () => {
  it("aborts once its reader unmounts: no failure shows and nothing is retried", async () => {
    const { held, client, wrapper, signalOf } = holdingHost()
    const { unmount } = renderHook(() => useToolQuery(KEY, "test_find_data", { text: "A" }), {
      wrapper,
    })
    await waitFor(() => expect(held).toHaveLength(1))
    expect(signalOf(0).aborted).toBe(false)
    unmount()
    await act(nextTask)
    expect(signalOf(0).aborted).toBe(true)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
    const state = client.getQueryState([...KEY, { text: "A" }])
    expect(state).toMatchObject({ status: "pending", fetchStatus: "idle", error: null })
    expect(state?.fetchFailureCount).toBe(0)
    expect(held).toHaveLength(1)
  })

  it("aborts the read its reader moved on from, and sends the new one at once", async () => {
    const { held, wrapper, signalOf } = holdingHost()
    const { result, rerender } = renderHook(
      ({ text }: { text: string }) =>
        useToolQuery<{ text: string }>(KEY, "test_find_data", { text }),
      { wrapper, initialProps: { text: "A" } },
    )
    await waitFor(() => expect(held).toHaveLength(1))
    rerender({ text: "B" })
    await waitFor(() => expect(held).toHaveLength(2))
    expect(held.map(({ args }) => args)).toEqual([{ text: "A" }, { text: "B" }])
    expect([signalOf(0).aborted, signalOf(1).aborted]).toEqual([true, false])
    act(() => held[1]?.answer({ text: "B" }))
    await waitFor(() => expect(result.current.data).toEqual({ text: "B" }))
    expect(result.current.error).toBeNull()
  })

  it("aborts a read dropped from a list of reads, the others running on", async () => {
    const { held, wrapper, signalOf } = holdingHost()
    const reads = (engines: string[]) =>
      engines.map((engine) => ({ key: KEY, tool: "test_find_data", args: { engine } }))
    const { rerender } = renderHook(({ engines }) => useToolQueries(reads(engines)), {
      wrapper,
      initialProps: { engines: ["hung", "prod-a"] },
    })
    await waitFor(() => expect(held).toHaveLength(2))
    rerender({ engines: ["prod-a"] })
    await act(nextTask)
    expect([signalOf(0).aborted, signalOf(1).aborted]).toEqual([true, false])
  })

  it("never sends a read cancelled in the same go as it started, as StrictMode's first mount", async () => {
    const { held, wrapper } = holdingHost()
    renderHook(() => useToolQuery(KEY, "test_find_data", { text: "A" }), {
      wrapper: ({ children }) => <StrictMode>{wrapper({ children })}</StrictMode>,
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
    expect(held).toHaveLength(1)
    expect(held[0]?.options?.signal?.aborted).toBe(false)
  })

  it("is no option a test host records: a read's call there names none", async () => {
    const actions: HostAction[] = []
    const client = createViewQueryClient()
    const { result } = renderHook(() => useToolQuery(KEY, "test_find_data", { text: "A" }), {
      wrapper: ({ children }) => (
        <TestViewHost
          client={client}
          tools={{ test_find_data: { found: 1 } }}
          onHostAction={(action) => actions.push(action)}
        >
          {children}
        </TestViewHost>
      ),
    })
    await waitFor(() => expect(result.current.data).toEqual({ found: 1 }))
    expect(actions).toEqual([{ type: "callTool", name: "test_find_data", args: { text: "A" } }])
  })
})

describe("a write", () => {
  it("takes no signal: a write sent is never cancelled", async () => {
    const { held, wrapper } = holdingHost()
    const { result, unmount } = renderHook(() => useToolMutation("test_retry_job"), { wrapper })
    act(() => result.current.mutate({ jobId: "j-1" }))
    await waitFor(() => expect(held).toHaveLength(1))
    unmount()
    expect(held[0]?.options).toBeUndefined()
  })
})

const HELD_KEY = ["test:held"]

/** A screen that reads the same as every other: `who` names it, its text the answer once read. */
function Reader({ who }: { readonly who: string }) {
  const { data } = useToolQuery<{ text: string }>(HELD_KEY, "test_find_data", { text: "A" })
  return <p data-testid={who}>{data?.text ?? "reading"}</p>
}

describe("a read whose last reader left", () => {
  it("hands its call under way to a reader of the same key that mounts in the same go, which gets its answer", async () => {
    const { held, wrapper, signalOf } = holdingHost()
    const { rerender } = render(<Reader key="start" who="start" />, { wrapper })
    await waitFor(() => expect(held).toHaveLength(1))
    // React unmounts the one screen and mounts the other in one commit, as a drill or Back does.
    rerender(<Reader key="screen" who="screen" />)
    await act(nextTask)
    expect(held).toHaveLength(1)
    expect(signalOf(0).aborted).toBe(false)
    act(() => held[0]?.answer({ text: "A" }))
    await waitFor(() => expect(screen.getByTestId("screen").textContent).toBe("A"))
    expect(held).toHaveLength(1)
  })

  it("aborts the call taken over once its new reader leaves too and nobody takes it", async () => {
    const { held, wrapper, signalOf } = holdingHost()
    const { rerender, unmount } = render(<Reader key="start" who="start" />, { wrapper })
    await waitFor(() => expect(held).toHaveLength(1))
    rerender(<Reader key="screen" who="screen" />)
    await act(nextTask)
    unmount()
    expect(signalOf(0).aborted).toBe(false)
    await act(nextTask)
    expect(signalOf(0).aborted).toBe(true)
    expect(held).toHaveLength(1)
  })

  it("sends anew where the call it left had failed, its retry waiting", async () => {
    const { held, wrapper } = holdingHost()
    const { rerender } = render(<Reader key="start" who="start" />, { wrapper })
    await waitFor(() => expect(held).toHaveLength(1))
    act(() => held[0]?.fail(new Error("The engine did not answer.")))
    await act(nextTask)
    rerender(<Reader key="screen" who="screen" />)
    await act(nextTask)
    // The failure is no call under way: the new reader's read goes out at once, not after a retry.
    expect(held).toHaveLength(2)
    act(() => held[1]?.answer({ text: "A" }))
    await waitFor(() => expect(screen.getByTestId("screen").textContent).toBe("A"))
  })
})

describe("a read still observed", () => {
  it("aborts its call at once where it starts over, as a write's invalidation does, and reads anew", async () => {
    const { held, client, wrapper, signalOf } = holdingHost()
    const { result } = renderHook(
      () => useToolQuery<{ text: string }>(HELD_KEY, "test_find_data", { text: "A" }),
      { wrapper },
    )
    await waitFor(() => expect(held).toHaveLength(1))
    act(() => held[0]?.answer({ text: "A" }))
    await waitFor(() => expect(result.current.data).toEqual({ text: "A" }))
    const invalidate = () => {
      void client.invalidateQueries({ queryKey: HELD_KEY })
    }
    act(invalidate)
    await waitFor(() => expect(held).toHaveLength(2))
    // A second invalidation while that read runs: its call sent before is never taken over.
    act(invalidate)
    expect(signalOf(1).aborted).toBe(true)
    await waitFor(() => expect(held).toHaveLength(3))
    act(() => held[2]?.answer({ text: "B" }))
    await waitFor(() => expect(result.current.data).toEqual({ text: "B" }))
  })
})

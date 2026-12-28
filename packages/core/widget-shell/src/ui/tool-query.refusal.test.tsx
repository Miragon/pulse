// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react"
import { spyHost } from "./tool-host.test-support.js"
import { useToolQuery, useViewData } from "./tool-query.js"
import { useDetailView } from "./use-detail-view.js"

/**
 * A refusal of the view's own (`isRefusal`): a code its feed's server leads a text with that the
 * kit does not know (`isPermanentError`), such as the engine module's instance an engine does not
 * know. The read never retries it, under the view's own client as under a test's, and keeps the
 * client's retries for everything else; a detail view's notice offers no Try again for it.
 */

interface Answer {
  value: string
}

const GONE = '[UNKNOWN_INSTANCE] Instance "x-1" is not on engine "prod", neither running nor ended.'
const isGone = (error: unknown) => error instanceof Error && error.message.startsWith("[UNKNOWN_")
const KEY = ["test:refusal", "prod"]
const ARGS = { id: "x-1", engine: "prod" }

const callTool = vi.fn()
const host = spyHost("test_refusal_data", callTool)
const wrapper = host.wrapper

beforeEach(() => {
  callTool.mockReset()
  host.reset()
})

afterEach(async () => {
  cleanup()
  await host.dispose()
})

const read = () =>
  renderHook(
    () => useViewData<Answer>(null, KEY, "test_refusal_data", ARGS, true, { isRefusal: isGone }),
    { wrapper },
  )

describe("useViewData with a refusal of its own", () => {
  it("fails at once on it under the view's own client: one call, no backoff", async () => {
    host.withRetries()
    callTool.mockRejectedValue(new Error(GONE))
    const { result } = read()
    // A retry would wait out its first backoff (1 s) first: 500 ms stays well below it.
    await waitFor(() => expect(result.current.error?.message).toBe(GONE), { timeout: 500 })
    expect(result.current.isFetching).toBe(false)
    expect(callTool).toHaveBeenCalledTimes(1)
  })

  it("keeps the client's retries for a failure a retry may change", async () => {
    host.withRetries()
    callTool
      .mockRejectedValueOnce(new Error("engine prod unreachable (ECONNREFUSED)"))
      .mockResolvedValue({ structuredContent: { value: "back" } })
    const { result } = read()
    await waitFor(() => expect(result.current.data).toEqual({ value: "back" }), { timeout: 3_000 })
    expect(callTool).toHaveBeenCalledTimes(2)
  })

  it("adds no retry where the client has none (a test's)", async () => {
    callTool.mockRejectedValue(new Error("engine prod unreachable (ECONNREFUSED)"))
    const { result } = read()
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(callTool).toHaveBeenCalledTimes(1)
  })
})

describe("useToolQuery with a refusal of its own", () => {
  it("fails at once on it under the view's own client, as useViewData does", async () => {
    host.withRetries()
    callTool.mockRejectedValue(new Error(GONE))
    const { result } = renderHook(
      () => useToolQuery<Answer>(KEY, "test_refusal_data", ARGS, { isRefusal: isGone }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.error?.message).toBe(GONE), { timeout: 500 })
    expect(callTool).toHaveBeenCalledTimes(1)
  })
})

describe("useDetailView with a refusal of its own", () => {
  function Detail() {
    const { data, guard, notice } = useDetailView<Answer>({
      initialData: { value: "seed" },
      key: KEY,
      tool: "test_refusal_data",
      args: ARGS,
      ready: true,
      emptyText: "Nothing",
      retryText: "Retry now",
      isRefusal: isGone,
    })
    if (!data) return guard
    return (
      <div>
        {notice}
        <p>{data.value}</p>
      </div>
    )
  }

  it("offers no retry from the notice when a refetch meets it, and keeps what it showed", async () => {
    callTool.mockRejectedValue(new Error(GONE))
    render(<Detail />, { wrapper })
    await act(() => host.client().invalidateQueries({ queryKey: KEY }))
    await waitFor(() => expect(document.querySelector('[data-slot="status-strip"]')).not.toBeNull())
    expect(screen.queryByRole("button", { name: "Retry now" })).toBeNull()
    expect(screen.getByText("seed")).toBeTruthy()
  })
})

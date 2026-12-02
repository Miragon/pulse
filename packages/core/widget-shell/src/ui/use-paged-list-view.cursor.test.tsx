// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { spyHost } from "./tool-host.test-support.js"
import { usePagedListView } from "./use-paged-list-view.js"

/**
 * `usePagedListView` with `selectNext`: a feed that pages the engines it reads two ways (the
 * cockpit's instance list, a Camunda 7 engine by offset and a Camunda 8 cluster by the cursor of
 * the page before) follows a page that names its next cursor by that cursor, and one that names
 * none by offset, as a list without `selectNext` always does.
 */

interface Page {
  items: string[]
  total: number
  next?: string | null
}

const toolResult = (p: Page) => ({ structuredContent: p })

const selectItems = (data: Page) => data.items
const selectTotal = (data: Page) => data.total
const selectNext = (data: Page) => data.next

const callTool = vi.fn()

const host = spyHost("test_hybrid_data", callTool)

function setup(initialData: Page, cursor = true) {
  return renderHook(
    () =>
      usePagedListView<string, Page>({
        initialData,
        key: ["test:hybrid", "list-1"],
        tool: "test_hybrid_data",
        args: { scope: "x" },
        searchArg: "search",
        pageSize: 2,
        ready: true,
        selectItems,
        selectTotal,
        ...(cursor ? { selectNext } : {}),
      }),
    { wrapper: host.wrapper },
  )
}

beforeEach(() => {
  callTool.mockReset()
  host.reset()
})

afterEach(async () => {
  cleanup()
  await host.dispose()
})

describe("usePagedListView with selectNext", () => {
  it("follows a page that names its next cursor by that cursor, never an offset, until one names none", async () => {
    const { result } = setup({ items: ["a", "b"], total: 5, next: "c1" })
    expect(result.current.paged.hasMore).toBe(true)

    callTool.mockResolvedValueOnce(toolResult({ items: ["c", "d"], total: 0, next: "c2" }))
    act(() => result.current.paged.loadMore())
    await waitFor(() => expect(result.current.paged.items).toEqual(["a", "b", "c", "d"]))
    expect(callTool).toHaveBeenLastCalledWith("test_hybrid_data", {
      scope: "x",
      after: "c1",
      maxResults: 2,
    })

    callTool.mockResolvedValueOnce(toolResult({ items: ["e"], total: 0, next: null }))
    act(() => result.current.paged.loadMore())
    await waitFor(() => expect(result.current.paged.items).toHaveLength(5))
    expect(callTool).toHaveBeenLastCalledWith("test_hybrid_data", {
      scope: "x",
      after: "c2",
      maxResults: 2,
    })
    expect(result.current.paged.hasMore).toBe(false)
  })

  it("follows a page that names no cursor by offset, as a list without selectNext does", async () => {
    for (const cursor of [true, false]) {
      callTool.mockReset()
      const { result, unmount } = setup({ items: ["a", "b"], total: 3 }, cursor)
      callTool.mockResolvedValueOnce(toolResult({ items: ["c"], total: 3 }))
      act(() => result.current.paged.loadMore())
      await waitFor(() => expect(result.current.paged.items).toEqual(["a", "b", "c"]))
      expect(callTool).toHaveBeenLastCalledWith("test_hybrid_data", {
        scope: "x",
        firstResult: 2,
        maxResults: 2,
      })
      expect(result.current.paged.hasMore).toBe(false)
      unmount()
      host.reset()
    }
  })

  it("asks page 0 from the first row, and counts no fewer than a cursor list shows and one more while a page follows", async () => {
    callTool.mockResolvedValueOnce(toolResult({ items: ["a", "b"], total: 1, next: "c1" }))
    const { result } = renderHook(
      () =>
        usePagedListView<string, Page>({
          initialData: null,
          key: ["test:hybrid", "list-2"],
          tool: "test_hybrid_data",
          args: {},
          pageSize: 2,
          ready: true,
          selectItems,
          selectTotal,
          selectNext,
        }),
      { wrapper: host.wrapper },
    )
    await waitFor(() => expect(result.current.paged.items).toEqual(["a", "b"]))
    expect(callTool).toHaveBeenCalledWith("test_hybrid_data", { firstResult: 0, maxResults: 2 })
    expect(result.current.paged.total).toBe(3)
  })
})

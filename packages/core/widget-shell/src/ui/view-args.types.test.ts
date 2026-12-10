import { describe, expectTypeOf, it } from "vitest"
import type {
  useCursorViewData,
  useDetailView,
  usePagedListView,
  usePagedViewData,
  useViewData,
} from "./index.js"

/**
 * Every hook that reads a feed takes its arguments as `useViewData` does, as any object: a view
 * that keeps the filter it shows as an interface hands it on as it is (the starter's exports audit
 * of 2026-12-10), with no spread to give it an index signature. Types are erased at run time:
 * `pnpm typecheck` holds them.
 */

/** A list's filter, typed as an interface. */
interface TicketsFilter {
  query?: string
  state?: "open" | "closed"
}

describe("a feed's arguments", () => {
  it("are any object in every hook that reads a feed, an interface included", () => {
    expectTypeOf<TicketsFilter>().toExtend<Parameters<typeof useViewData>[3]>()
    expectTypeOf<TicketsFilter>().toExtend<Parameters<typeof usePagedListView>[0]["args"]>()
    expectTypeOf<TicketsFilter>().toExtend<Parameters<typeof usePagedViewData>[0]["args"]>()
    expectTypeOf<TicketsFilter>().toExtend<Parameters<typeof useCursorViewData>[0]["args"]>()
    expectTypeOf<TicketsFilter>().toExtend<Parameters<typeof useDetailView>[0]["args"]>()
  })
})

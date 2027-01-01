// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import {
  createTestQueryClient,
  createViewQueryClient,
  TestViewHost,
} from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../../tool-names.js"
import { useEngineAction, type ActionConfirmation } from "./engine-action.js"
import { WRITE_POLICY } from "./write-policy.js"

let allowed: string[]
/** The engines the feed names read-only. */
let readOnlyEngines: string[]
const write = vi.fn<(name: string, args: object) => unknown>()

// One retry-free client per test; the test reads and spies on its cache.
let queryClient = createTestQueryClient()

const TOOLS: Record<string, unknown> = {
  [ENGINE_WIDGET_ACTIONS_DATA]: () => ({ allowedActions: allowed, readOnlyEngines }),
  ...Object.fromEntries(
    Object.keys(WRITE_POLICY).map((name) => [
      name,
      (args: object) =>
        Promise.resolve(write(name, args)).then((result) => ({ structuredContent: result })),
    ]),
  ),
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <TestViewHost tools={TOOLS} client={queryClient}>
      {children}
    </TestViewHost>
  )
}

interface RetryArgs extends Record<string, unknown> {
  jobId: string
  retries: number
}

function retryAction(resetOn?: unknown) {
  return renderHook(
    ({ reset }: { reset: unknown }) =>
      useEngineAction<RetryArgs>({
        tool: "engine_set_job_retries",
        engine: "prod",
        target: (args) => args.jobId,
        resetOn: reset,
      }),
    { wrapper, initialProps: { reset: resetOn } },
  )
}

const FEEDBACK = { success: "Job retried", failure: "Couldn't retry the job" }

const CONFIRM: ActionConfirmation = {
  title: "Resolve this incident?",
  description: "Marks it resolved.",
  target: [["Incident", "inc-1"]],
  confirmLabel: "Resolve incident",
  keepLabel: "Keep open",
}

beforeEach(() => {
  allowed = ["engine_set_job_retries", "engine_resolve_incident"]
  readOnlyEngines = []
  write.mockReset()
  write.mockReturnValue({ success: true })
})

afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
  vi.restoreAllMocks()
})

describe("useEngineAction: the gate", () => {
  it("is not allowed (and runs nothing) until the deployment's feed allows it", async () => {
    allowed = []
    const { result } = retryAction()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(result.current.allowed).toBe(false)
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    expect(write).not.toHaveBeenCalled()
  })

  it("is closed while the subject's state does not allow the write, the gate notwithstanding", async () => {
    const { result, rerender } = renderHook(
      ({ available }: { available: boolean }) =>
        useEngineAction<RetryArgs>({
          tool: "engine_set_job_retries",
          engine: "prod",
          target: (args) => args.jobId,
          available,
        }),
      { wrapper, initialProps: { available: false } },
    )
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(result.current.allowed).toBe(false)
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    expect(write).not.toHaveBeenCalled()

    rerender({ available: true })
    expect(result.current.allowed).toBe(true)
  })

  /** Without an engine the write goes to the default engine, which may be the read-only one. */
  it.each<[string, string | undefined, string[], boolean]>([
    ["closed on the read-only engine", "prod", ["prod"], false],
    ["open on another engine than the read-only one", "test", ["prod"], true],
    ["closed without an engine while one profile is read-only", undefined, ["prod"], false],
    ["open without an engine while no profile is read-only", undefined, [], true],
  ])("%s", async (_case, engine, readOnly, expected) => {
    readOnlyEngines = readOnly
    const { result } = renderHook(
      () =>
        useEngineAction<RetryArgs>({
          tool: "engine_set_job_retries",
          engine,
          target: (args) => args.jobId,
        }),
      { wrapper },
    )
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(result.current.allowed).toBe(expected)
  })
})

describe("useEngineAction: the write", () => {
  it("runs per target: pending, then done with the result, then the targeted refresh", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    write.mockReturnValue({ success: true, retries: 1 })
    const { result } = retryAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))

    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    expect(result.current.pending("job-1")).toBe(true)
    expect(result.current.pending("job-2")).toBe(false)
    expect(result.current.pending()).toBe(true)
    await waitFor(() => expect(result.current.done.has("job-1")).toBe(true))

    expect(write).toHaveBeenCalledWith("engine_set_job_retries", { jobId: "job-1", retries: 1 })
    expect(result.current.done.get("job-1")).toEqual({
      args: { jobId: "job-1", retries: 1 },
      result: { success: true, retries: 1 },
    })
    expect(result.current.pending()).toBe(false)
    const refreshed = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0])
    expect(refreshed).toEqual(WRITE_POLICY.engine_set_job_retries.invalidates)
  })

  it("keeps a failure at its target until that target runs again, and refreshes nothing", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries")
    write.mockImplementationOnce(() => {
      throw new Error("job gone")
    })
    const onError = vi.fn()
    const { result } = retryAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))

    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { onError, feedback: FEEDBACK }))
    await waitFor(() => expect(result.current.error("job-1")?.message).toBe("job gone"))
    expect(result.current.error("job-2")).toBeNull()
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "job gone" }))
    expect(invalidate).not.toHaveBeenCalled()

    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    expect(result.current.error("job-1")).toBeNull()
    await waitFor(() => expect(result.current.done.has("job-1")).toBe(true))
  })

  it("ignores a second run of a target that is still in flight", async () => {
    let finish!: (value: unknown) => void
    write.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result } = retryAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    act(() => finish({ success: true }))
    await waitFor(() => expect(result.current.pending()).toBe(false))
    expect(write).toHaveBeenCalledTimes(1)
  })

  it("drops the success marks when fresh server data arrives", async () => {
    const { result, rerender } = retryAction({ rows: 1 })
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() =>
      result.current.run(
        { jobId: "job-1", retries: 1 },
        { onSuccess: () => {}, feedback: FEEDBACK },
      ),
    )
    await waitFor(() => expect(result.current.done.size).toBe(1))
    rerender({ reset: { rows: 0 } })
    expect(result.current.done.size).toBe(0)
  })
})

describe("useEngineAction: a write that asks first", () => {
  function resolveAction() {
    return renderHook(
      ({ available }: { available: boolean }) =>
        useEngineAction<{ incidentId: string }>({
          tool: "engine_resolve_incident",
          engine: "prod",
          target: (args) => args.incidentId,
          available,
        }),
      { wrapper, initialProps: { available: true } },
    )
  }

  it("withdraws an unanswered question when the state stops allowing the write", async () => {
    const { result, rerender } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    expect(result.current.confirmation).not.toBeNull()

    // The instance ended while the dialog was open.
    rerender({ available: false })
    expect(result.current.confirmation).toBeNull()
    act(() => result.current.confirm())
    // The state coming back does not resurrect the old question.
    rerender({ available: true })
    expect(result.current.confirmation).toBeNull()
    expect(write).not.toHaveBeenCalled()
  })

  it("keeps a question whose write is in flight: the dialog must show its outcome", async () => {
    let finish!: (value: unknown) => void
    write.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result, rerender } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    act(() => result.current.confirm())

    rerender({ available: false })
    expect(result.current.confirmation).not.toBeNull()
    expect(result.current.pending("inc-1")).toBe(true)
    act(() => finish({ success: true }))
    await waitFor(() => expect(result.current.confirmation).toBeNull())
    expect(write).toHaveBeenCalledTimes(1)
  })

  it("refuses to run without a confirmation that names its target", async () => {
    const { result } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    expect(() => result.current.run({ incidentId: "inc-1" }, { feedback: FEEDBACK })).toThrow(
      /asks first/,
    )
    expect(write).not.toHaveBeenCalled()
  })

  it("asks, runs on confirm, and closes the question once the write succeeded", async () => {
    const onSuccess = vi.fn()
    const { result } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))

    act(() =>
      result.current.run(
        { incidentId: "inc-1" },
        { confirm: CONFIRM, onSuccess, feedback: FEEDBACK },
      ),
    )
    expect(result.current.confirmation).toEqual({ target: "inc-1", spec: CONFIRM })
    expect(write).not.toHaveBeenCalled()

    act(() => result.current.confirm())
    expect(result.current.pending("inc-1")).toBe(true)
    await waitFor(() => expect(result.current.confirmation).toBeNull())
    expect(write).toHaveBeenCalledWith("engine_resolve_incident", { incidentId: "inc-1" })
    expect(onSuccess).toHaveBeenCalledWith({ success: true })
  })

  it("keeps the question open with its failure; dismissing keeps the failure for the row", async () => {
    write.mockImplementation(() => {
      throw new Error("not resolvable")
    })
    const { result } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    act(() => result.current.confirm())
    await waitFor(() => expect(result.current.error("inc-1")?.message).toBe("not resolvable"))
    expect(result.current.confirmation).not.toBeNull()

    act(() => result.current.dismiss())
    expect(result.current.confirmation).toBeNull()
    expect(result.current.error("inc-1")?.message).toBe("not resolvable")

    // Asking again starts a fresh question: the old failure does not greet it.
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    expect(result.current.error("inc-1")).toBeNull()
  })

  it("cannot be dismissed or confirmed again while the write is in flight", async () => {
    let finish!: (value: unknown) => void
    write.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result } = resolveAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    act(() => result.current.confirm())
    act(() => result.current.dismiss())
    act(() => result.current.confirm())
    expect(result.current.confirmation).not.toBeNull()
    act(() => finish({ success: true }))
    await waitFor(() => expect(result.current.confirmation).toBeNull())
    expect(write).toHaveBeenCalledTimes(1)
  })
})

describe("useEngineAction: the feedback (U9: a write is never silent)", () => {
  // The test host brings the toast stack.
  const toastWrapper = wrapper

  const toast = (title: string) =>
    document.querySelector(`[data-slot="toast"]`)?.textContent?.includes(title)
      ? document.querySelector(`[data-slot="toast"]`)
      : null

  function action<TResult = unknown>(
    tool: "engine_set_job_retries" | "engine_resolve_incident" = "engine_set_job_retries",
  ) {
    return renderHook(
      () =>
        useEngineAction<Record<string, unknown>, TResult>({
          tool,
          engine: "prod",
          target: (args) => String(args.jobId ?? args.incidentId),
        }),
      { wrapper: toastWrapper },
    )
  }

  it("confirms a success with a toast naming the object", async () => {
    const { result } = action()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    await waitFor(() => expect(toast("Job retried")?.getAttribute("data-tone")).toBe("success"))
  })

  it("lets the result word the success", async () => {
    write.mockReturnValue({ outcome: "resolved" })
    const { result } = action<{ outcome: string }>()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() =>
      result.current.run(
        { jobId: "job-1" },
        { feedback: { success: (r) => `Outcome ${r.outcome}`, failure: "x" } },
      ),
    )
    await waitFor(() => expect(toast("Outcome resolved")).not.toBeNull())
  })

  it("reports a failure as a danger toast: the object, then the reason in words", async () => {
    write.mockImplementation(() => {
      throw new Error("[503 ProcessEngineException] down (engine prod)")
    })
    const { result } = action()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    await waitFor(() => expect(toast("Couldn't retry the job")).not.toBeNull())
    const shown = toast("Couldn't retry the job")!
    expect(shown.getAttribute("data-tone")).toBe("danger")
    expect(shown.textContent).toContain("Engine prod is unreachable (HTTP 503).")
    expect(shown.textContent).not.toContain("ProcessEngineException")
  })

  it("says that a write whose answer never came may have worked, never to try again at once", async () => {
    write.mockImplementation(() => {
      throw new Error("Request timed out")
    })
    const { result } = action()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    await waitFor(() => expect(toast("Couldn't retry the job")).not.toBeNull())
    expect(toast("Couldn't retry the job")?.textContent).toContain(
      "It may have worked anyway. Check the current state before you try again.",
    )
    expect(write).toHaveBeenCalledTimes(1)
  })

  it("sends a write the read-only engine refuses once, and words it once: at its control", async () => {
    // The view's own client: no write is retried, a refusal no retry changes least of all.
    queryClient = createViewQueryClient()
    const refusal =
      '[ENGINE_READ_ONLY] Engine "prod" is read-only on this server: its profile sets readOnly, so no tool writes to it. Nothing was sent.'
    write.mockImplementation(() => {
      throw new Error(refusal)
    })
    const { result } = action()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    await waitFor(() => expect(result.current.error("job-1")?.message).toBe(refusal))
    expect(write).toHaveBeenCalledTimes(1)
    expect(document.querySelector(`[data-slot="toast"]`)).toBeNull()
  })

  it("leaves a confirmed write's failure to its dialog: no second, toast-shaped copy", async () => {
    write.mockImplementation(() => {
      throw new Error("not resolvable")
    })
    const { result } = action("engine_resolve_incident")
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ incidentId: "inc-1" }, { confirm: CONFIRM, feedback: FEEDBACK }))
    act(() => result.current.confirm())
    await waitFor(() => expect(result.current.error("inc-1")?.message).toBe("not resolvable"))
    expect(document.querySelector(`[data-slot="toast"]`)).toBeNull()
  })
})

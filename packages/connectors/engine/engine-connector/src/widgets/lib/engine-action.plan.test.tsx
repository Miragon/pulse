// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import {
  createTestQueryClient,
  describeError,
  TestViewHost,
} from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../../tool-names.js"
import { useEngineAction, type ActionConfirmation } from "./engine-action.js"

/**
 * A view's destructive write (W7 (c) of #842): the person confirms it in its dialog, then
 * `useEngineAction` sends the call that answers the plan and the call that carries its token, and
 * reports the second's outcome as the write's.
 */

const TOKEN = "v1.plan.mac"
const sent = vi.fn<(name: string, args: Record<string, unknown>) => unknown>()
let queryClient = createTestQueryClient()

/** The cancel as the server answers it: its plan without a token, its write with one. */
function cancel(args: Record<string, unknown>) {
  sent("engine_delete_process_instance", args)
  if (args.planToken === undefined) {
    const plan = { tool: "engine_delete_process_instance", engine: "prod", requests: [] }
    return { structuredContent: { status: "planned", plan, planToken: TOKEN } }
  }
  if (args.planToken !== TOKEN)
    throw new Error("[PLAN_TOKEN_OTHER_PLAN] planToken confirms a plan…")
  return { structuredContent: { success: true, processInstanceId: args.processInstanceId } }
}

const TOOLS: Record<string, unknown> = {
  [ENGINE_WIDGET_ACTIONS_DATA]: () => ({
    allowedActions: ["engine_delete_process_instance", "engine_set_job_retries"],
    readOnlyEngines: [],
  }),
  engine_delete_process_instance: (args: Record<string, unknown>) => Promise.resolve(cancel(args)),
  engine_set_job_retries: (args: Record<string, unknown>) => {
    sent("engine_set_job_retries", args)
    return Promise.resolve({ structuredContent: { success: true } })
  },
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <TestViewHost tools={TOOLS} client={queryClient}>
      {children}
    </TestViewHost>
  )
}

const CONFIRM: ActionConfirmation = {
  title: "Cancel this instance?",
  description: "Cancels it.",
  target: [["Instance", "pi-1"]],
  confirmLabel: "Cancel instance",
  keepLabel: "Keep instance",
  destructive: true,
}
const FEEDBACK = { success: "Instance cancelled", failure: "Couldn't cancel the instance" }

function cancelAction() {
  return renderHook(
    () =>
      useEngineAction<{ processInstanceId: string; engine: string }, { success: boolean }>({
        tool: "engine_delete_process_instance",
        engine: "prod",
        target: (args) => args.processInstanceId,
      }),
    { wrapper },
  )
}

beforeEach(() => {
  sent.mockReset()
})

afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

describe("useEngineAction: a destructive write on its plan", () => {
  it("sends nothing until the person confirms, then the plan's call and the call with its token", async () => {
    const { result } = cancelAction()
    await waitFor(() => expect(result.current.allowed).toBe(true))
    const args = { processInstanceId: "pi-1", engine: "prod" }
    act(() => result.current.run(args, { confirm: CONFIRM, feedback: FEEDBACK }))
    expect(sent).not.toHaveBeenCalled()

    act(() => result.current.confirm())
    await waitFor(() => expect(result.current.done.has("pi-1")).toBe(true))
    expect(sent.mock.calls).toEqual([
      ["engine_delete_process_instance", args],
      ["engine_delete_process_instance", { ...args, planToken: TOKEN }],
    ])
    expect(result.current.done.get("pi-1")?.result).toEqual({
      success: true,
      processInstanceId: "pi-1",
    })
    expect(result.current.confirmation).toBeNull()
  })

  it("reports a refused token as the write's failure, in the dialog that confirmed it", async () => {
    const refusing = { ...TOOLS }
    refusing.engine_delete_process_instance = (args: Record<string, unknown>) =>
      Promise.resolve(cancel({ ...args, planToken: args.planToken && "v1.other.mac" }))
    const { result } = renderHook(
      () =>
        useEngineAction<{ processInstanceId: string }>({
          tool: "engine_delete_process_instance",
          engine: "prod",
          target: (args) => args.processInstanceId,
        }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <TestViewHost tools={refusing} client={queryClient}>
            {children}
          </TestViewHost>
        ),
      },
    )
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() =>
      result.current.run({ processInstanceId: "pi-1" }, { confirm: CONFIRM, feedback: FEEDBACK }),
    )
    act(() => result.current.confirm())
    await waitFor(() =>
      expect(result.current.error("pi-1")?.message).toMatch(/PLAN_TOKEN_OTHER_PLAN/),
    )
    expect(result.current.errorSaid("pi-1")).toBe(true)
    expect(result.current.done.size).toBe(0)
    expect(sent).toHaveBeenCalledTimes(2)
  })

  // A chat app whose client elicits asks the person within the plan's call (W7 (c) of #842); the
  // server answers their no with the plan they declined.
  const DECLINED = { status: "declined", plan: { tool: "engine_delete_process_instance" } }
  it.each([
    ["declined it", { structuredContent: DECLINED }, null],
    ["left it unanswered", { resultType: "input_required", requestState: TOKEN }, /input_required/],
  ])(
    "reports no write where the person's chat app asked them and they %s: nothing was sent",
    async (_case, answer, error) => {
      const onSuccess = vi.fn()
      const asking = {
        ...TOOLS,
        engine_delete_process_instance: (args: Record<string, unknown>) => {
          sent("engine_delete_process_instance", args)
          return Promise.resolve(answer)
        },
      }
      const { result } = renderHook(
        () =>
          useEngineAction<{ processInstanceId: string }>({
            tool: "engine_delete_process_instance",
            engine: "prod",
            target: (args) => args.processInstanceId,
          }),
        {
          wrapper: ({ children }: { children: ReactNode }) => (
            <TestViewHost tools={asking} client={queryClient}>
              {children}
            </TestViewHost>
          ),
        },
      )
      await waitFor(() => expect(result.current.allowed).toBe(true))
      const options = { confirm: CONFIRM, feedback: FEEDBACK, onSuccess }
      act(() => result.current.run({ processInstanceId: "pi-1" }, options))
      act(() => result.current.confirm())
      await waitFor(() => expect(result.current.pending("pi-1")).toBe(false))
      expect(result.current.done.size).toBe(0)
      expect(onSuccess).not.toHaveBeenCalled()
      if (error === null) {
        expect(result.current.error("pi-1")).toBeNull()
        expect(result.current.confirmation).toBeNull()
      } else {
        expect(result.current.error("pi-1")?.message).toMatch(error)
        expect(result.current.errorSaid("pi-1")).toBe(true)
        // The dialog words it as widget-shell does an ask handed back, never an unknown failure.
        expect(describeError(result.current.error("pi-1"), "en").title).toBe(
          "Nothing was sent because your chat app didn't ask you",
        )
      }
      expect(sent).toHaveBeenCalledTimes(1)
    },
  )

  it("runs a write that answers no plan once, as before", async () => {
    const { result } = renderHook(
      () =>
        useEngineAction<{ jobId: string; retries: number }>({
          tool: "engine_set_job_retries",
          engine: "prod",
          target: (args) => args.jobId,
        }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.allowed).toBe(true))
    act(() => result.current.run({ jobId: "job-1", retries: 1 }, { feedback: FEEDBACK }))
    await waitFor(() => expect(result.current.done.has("job-1")).toBe(true))
    expect(sent.mock.calls).toEqual([["engine_set_job_retries", { jobId: "job-1", retries: 1 }]])
  })
})

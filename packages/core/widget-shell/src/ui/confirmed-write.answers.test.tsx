// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react"
import { useConfirmedWrite } from "./confirmed-write.js"
import { createTestQueryClient, TestViewHost, type HostAction } from "./test-view-host.js"

/**
 * A write's own answer is its outcome, over `TestViewHost`. Only the server's plan step answers a
 * plan, the person's no (`declined` with the plan they declined) or an ask handed back, and only
 * to a call without the token: a write whose own answer says `declined` (a request it declined)
 * is reported as done, on its one call as after the person's yes, and a yes never writes twice.
 */

const TOOL = "requests_decline_request"
const TOKEN = "v1.plan.mac"
const PLAN = {
  status: "planned",
  plan: { tool: TOOL, targets: { requestId: "r-1" }, requests: [] },
  planToken: TOKEN,
}
/** The decline's own answer: the request it declined, in the words of its system. */
const DECLINED_REQUEST = { requestId: "r-1", status: "declined" }

type Args = { requestId: string }

let actions: HostAction[] = []
let client = createTestQueryClient()
const sent = () => actions.flatMap((action) => (action.type === "callTool" ? [action.args] : []))
const toastWith = (text: string) => screen.queryByText(text)?.closest('[data-slot="toast"]')

const FEEDBACK = { success: "Request declined", failure: "Couldn't decline the request" }

function renderWrite(tool: unknown, onSuccess: (result: unknown, args: Args) => void) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestViewHost tools={{ [TOOL]: tool }} onHostAction={(a) => actions.push(a)} client={client}>
      {children}
    </TestViewHost>
  )
  return renderHook(() => useConfirmedWrite<Args>(TOOL, { feedback: FEEDBACK, onSuccess }), {
    wrapper,
  })
}

async function ready(result: { current: ReturnType<typeof useConfirmedWrite<Args>> | null }) {
  await waitFor(() => expect(result.current).not.toBeNull())
  return () => result.current as ReturnType<typeof useConfirmedWrite<Args>>
}

// A toast, or a widget's onSuccess, comes at the commit, but renderHook hands over the hook's state
// only in an effect after it, which on a loaded run can come after waitFor returns: a test that
// waited for either waits for the call to end before it reads the hook.
async function settled(write: () => ReturnType<typeof useConfirmedWrite<Args>>) {
  await waitFor(() => expect(write().pending).toBe(false))
}

beforeEach(() => {
  actions = []
})

afterEach(() => {
  cleanup()
  client = createTestQueryClient()
})

describe("useConfirmedWrite: a write's own answer", () => {
  it.each([
    ["names what it declined", DECLINED_REQUEST],
    ["says declined alone", { status: "declined" }],
  ])(
    "is reported as done on its one call where it %s, never as the person's no",
    async (_case, answer) => {
      const onSuccess = vi.fn()
      const { result } = renderWrite(() => ({ structuredContent: answer }), onSuccess)
      const write = await ready(result)
      act(() => write().run({ requestId: "r-1" }))
      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(answer, { requestId: "r-1" }))
      await settled(write)
      expect(toastWith("Request declined")?.getAttribute("data-tone")).toBe("success")
      expect(toastWith("Couldn't decline the request")).toBeFalsy()
      expect(write().plan).toBeNull()
    },
  )

  it("is the outcome after the person's yes, whatever it says, and a second yes sends nothing", async () => {
    const onSuccess = vi.fn()
    const decline = (args: Record<string, unknown>) => ({
      structuredContent: args.planToken === TOKEN ? DECLINED_REQUEST : PLAN,
    })
    const { result } = renderWrite(decline, onSuccess)
    const write = await ready(result)
    act(() => write().run({ requestId: "r-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())

    act(() => write().confirm())
    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledWith(DECLINED_REQUEST, { requestId: "r-1" }),
    )
    // onSuccess runs in the tick that resets the state, which may render a moment later.
    await waitFor(() => expect(write().plan).toBeNull())
    expect(write().error).toBeNull()
    expect(toastWith("Request declined")).toBeTruthy()
    act(() => write().confirm())
    expect(sent()).toEqual([{ requestId: "r-1" }, { requestId: "r-1", planToken: TOKEN }])
  })
})

describe("useConfirmedWrite: a failure after the person's yes", () => {
  it("stays in the plan's dialog where the token still holds, and a second yes tries again", async () => {
    const onSuccess = vi.fn()
    const unreachable = "[ENGINE_UNREACHABLE] The engine did not answer."
    const failing = (args: Record<string, unknown>) =>
      args.planToken === undefined
        ? { structuredContent: PLAN }
        : { isError: true, content: [{ type: "text", text: unreachable }] }
    const { result } = renderWrite(failing, onSuccess)
    const write = await ready(result)
    act(() => write().run({ requestId: "r-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())

    act(() => write().confirm())
    await waitFor(() => expect(write().error?.message).toBe(unreachable))
    expect(write().plan).not.toBeNull()
    expect(toastWith("Couldn't decline the request")).toBeFalsy()
    act(() => write().confirm())
    await waitFor(() => expect(sent()).toHaveLength(3))
    expect(sent()[2]).toEqual({ requestId: "r-1", planToken: TOKEN })
    expect(onSuccess).not.toHaveBeenCalled()
  })
})

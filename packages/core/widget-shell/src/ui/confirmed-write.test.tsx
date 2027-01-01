// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react"
import { useConfirmedWrite, type ConfirmedWriteOptions } from "./confirmed-write.js"
import { describeError } from "./describe-error.js"
import { createTestQueryClient, TestViewHost, type HostAction } from "./test-view-host.js"

/**
 * A widget's registrar write that plans first (W7 (c) of #842), over `TestViewHost`. On 0.39.0 a
 * widget that followed the starter's skill wrote through `useToolMutation`, which took the plan's
 * answer (`{ status: "planned", planToken }`) for the write's: nothing was sent and the toast said
 * it was done. Here a plan waits for the person's yes, its token goes back with the same
 * arguments, and only that call's answer is the outcome.
 */

const TOOL = "notes_delete_note"
const TOKEN = "v1.plan.mac"
const PLAN = {
  status: "planned",
  plan: {
    tool: TOOL,
    environment: "production",
    targets: { noteId: "n-1" },
    requests: [{ method: "DELETE", path: "/notes/n-1" }],
  },
  planToken: TOKEN,
  expiresAt: "2026-12-10T10:05:00.000Z",
}
const DELETED = { success: true, noteId: "n-1" }
/** The server's answer to the person's no where their chat app asked them: the plan declined. */
const DECLINED = { status: "declined", plan: PLAN.plan }

type Args = { noteId: string }

let actions: HostAction[] = []
let client = createTestQueryClient()
const record = (action: HostAction) => actions.push(action)
const sent = () => actions.flatMap((action) => (action.type === "callTool" ? [action.args] : []))

/** The note's delete as the server answers it: its plan without a token, its write with one. */
function planningDelete(args: Record<string, unknown>) {
  if (args.planToken === undefined) return { structuredContent: PLAN }
  if (args.planToken !== TOKEN) {
    return { isError: true, content: [{ type: "text", text: "[PLAN_TOKEN_OTHER_PLAN] …" }] }
  }
  return { structuredContent: DELETED }
}

const FEEDBACK = { success: "Note deleted", failure: "Couldn't delete the note" }

function renderWrite(
  tool: unknown,
  options: Partial<ConfirmedWriteOptions<Args, unknown>> = {},
  locale?: string,
) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestViewHost tools={{ [TOOL]: tool }} onHostAction={record} client={client} locale={locale}>
      {children}
    </TestViewHost>
  )
  return renderHook(() => useConfirmedWrite<Args>(TOOL, { feedback: FEEDBACK, ...options }), {
    wrapper,
  })
}

/** The hook once the test host is ready (it waits for its locale). */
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

const toastWith = (text: string) => screen.queryByText(text)?.closest('[data-slot="toast"]')

beforeEach(() => {
  actions = []
})

afterEach(() => {
  cleanup()
  client = createTestQueryClient()
})

describe("useConfirmedWrite: a write that plans first", () => {
  it("never reads the plan as done: no onSuccess, no toast, nothing invalidated, the plan waits", async () => {
    const onSuccess = vi.fn()
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const { result } = renderWrite(planningDelete, { onSuccess, invalidateKeys: [["notes:list"]] })
    const write = await ready(result)

    act(() => write().run({ noteId: "n-1" }))
    // Settled either way: the plan waits, or (0.39.0's useToolMutation) its answer read as done.
    await waitFor(() => expect(write().plan !== null || onSuccess.mock.calls.length > 0).toBe(true))
    expect(onSuccess).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
    expect(toastWith("Note deleted")).toBeFalsy()
    expect(sent()).toEqual([{ noteId: "n-1" }])
    expect(write().pending).toBe(false)
    expect(write().plan).toEqual({
      tool: TOOL,
      environment: "production",
      targets: { noteId: "n-1" },
      requests: [{ method: "DELETE", path: "/notes/n-1" }],
      args: { noteId: "n-1" },
      expiresAt: "2026-12-10T10:05:00.000Z",
    })
  })

  it("on the person's yes sends the same arguments with the plan's token and reports that answer", async () => {
    const onSuccess = vi.fn()
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const { result } = renderWrite(planningDelete, { onSuccess, invalidateKeys: [["notes:list"]] })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())

    act(() => write().confirm())
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(DELETED, { noteId: "n-1" }))
    expect(sent()).toEqual([{ noteId: "n-1" }, { noteId: "n-1", planToken: TOKEN }])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notes:list"] })
    expect(toastWith("Note deleted")?.getAttribute("data-tone")).toBe("success")
    // onSuccess runs in the tick that resets the state, which may render a moment later.
    await waitFor(() => expect(write().plan).toBeNull())
    expect(write().error).toBeNull()
  })

  it("words the success from the answer and the arguments where it asks to", async () => {
    const success = vi.fn((_: unknown, args: Args) => `Note ${args.noteId} deleted`)
    const { result } = renderWrite(planningDelete, { feedback: { ...FEEDBACK, success } })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())
    act(() => write().confirm())
    await waitFor(() => expect(toastWith("Note n-1 deleted")).toBeTruthy())
    expect(success).toHaveBeenCalledWith(DELETED, { noteId: "n-1" })
  })

  it("sends nothing more where the person keeps things as they are", async () => {
    const onSuccess = vi.fn()
    const { result } = renderWrite(planningDelete, { onSuccess })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())

    act(() => write().dismiss())
    expect(write().plan).toBeNull()
    act(() => write().confirm())
    expect(sent()).toEqual([{ noteId: "n-1" }])
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it("sends one call at a time: a second run while the first is under way sends nothing", async () => {
    let answer: (value: unknown) => void = () => undefined
    const slow = () => new Promise((resolve) => (answer = resolve))
    const { result } = renderWrite(slow)
    const write = await ready(result)
    act(() => {
      write().run({ noteId: "n-1" })
      write().run({ noteId: "n-2" })
    })
    expect(write().pending).toBe(true)
    await act(async () => answer({ structuredContent: PLAN }))
    expect(sent()).toEqual([{ noteId: "n-1" }])
  })
})

describe("useConfirmedWrite: a plan that ran nothing says so", () => {
  // The token's call of a plan the server no longer takes: it holds five minutes.
  const EXPIRED =
    "[PLAN_TOKEN_EXPIRED] planToken expired at 2026-12-10T10:05:00.000Z: a plan holds 5 minutes. Call again without planToken for a new plan."

  // Its dialog would offer only the same token again: the plan ends, and the change starts anew.
  it("drops an expired plan, toasts that nothing was sent, and reports no write", async () => {
    const onSuccess = vi.fn()
    const expiring = (args: Record<string, unknown>) =>
      args.planToken === undefined
        ? { structuredContent: PLAN }
        : { isError: true, content: [{ type: "text", text: EXPIRED }] }
    const { result } = renderWrite(expiring, { onSuccess })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())
    act(() => write().confirm())
    await waitFor(() => expect(toastWith("Couldn't delete the note")).toBeTruthy())
    await settled(write)

    expect(toastWith("Couldn't delete the note")?.getAttribute("data-tone")).toBe("danger")
    expect(toastWith("Couldn't delete the note")?.textContent).toContain(
      "Nothing was sent because the plan is no longer valid. Start the change again for a new plan.",
    )
    expect(onSuccess).not.toHaveBeenCalled()
    expect(write().plan).toBeNull()
    expect(write().error).toBeNull()
    act(() => write().confirm())
    expect(sent()).toEqual([{ noteId: "n-1" }, { noteId: "n-1", planToken: TOKEN }])
  })

  // A chat app whose client elicits asks the person within the plan's call (W7 (c) of #842). An
  // ask it hands back reached no one: the person clicked and saw no question, so a toast says so.
  it("reports no write where the person's chat app handed its ask back: a toast says nothing was sent", async () => {
    const onSuccess = vi.fn()
    const unanswered = { resultType: "input_required", requestState: TOKEN }
    const { result } = renderWrite(() => unanswered, { onSuccess })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(toastWith("Couldn't delete the note")).toBeTruthy())
    await settled(write)

    const toast = toastWith("Couldn't delete the note")
    expect(toast?.getAttribute("data-tone")).toBe("danger")
    expect(toast?.textContent).toContain(
      "Nothing was sent because your chat app didn't ask you. Try again. If it happens again, make the change another way.",
    )
    expect(onSuccess).not.toHaveBeenCalled()
    expect(write().plan).toBeNull()
    expect(write().error).toBeNull()
    expect(sent()).toEqual([{ noteId: "n-1" }])
  })

  it("says it in German where the view speaks German", async () => {
    const { result } = renderWrite(
      () => ({ resultType: "input_required", requestState: TOKEN }),
      { feedback: { success: "Notiz gelöscht", failure: "Notiz konnte nicht gelöscht werden" } },
      "de",
    )
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(toastWith("Notiz konnte nicht gelöscht werden")).toBeTruthy())
    expect(toastWith("Notiz konnte nicht gelöscht werden")?.textContent).toContain(
      "Es wurde nichts gesendet, weil deine Chat-App dich nicht gefragt hat. Versuch es noch mal.",
    )
  })

  // On 0.40.0 their no raised a red toast; the cockpit closes as on a dismissed dialog instead.
  it("says nothing where the person said no in their chat app's ask, as a dismissed dialog", async () => {
    const onSuccess = vi.fn()
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const { result } = renderWrite(() => ({ structuredContent: DECLINED }), {
      onSuccess,
      invalidateKeys: [["notes:list"]],
    })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().pending).toBe(false))
    // Give a toast the time it would take to show.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(toastWith("Couldn't delete the note")).toBeFalsy()
    expect(toastWith("Note deleted")).toBeFalsy()
    expect(document.querySelector('[data-slot="toast"]')).toBeNull()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
    expect(write().plan).toBeNull()
    expect(write().error).toBeNull()
    expect(sent()).toEqual([{ noteId: "n-1" }])
  })

  it("toasts a refusal of the plan's own call, with no plan left waiting", async () => {
    const readOnly = {
      isError: true,
      content: [{ type: "text", text: "[ENGINE_READ_ONLY] Engine prod is read-only." }],
    }
    const { result } = renderWrite(() => readOnly)
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(toastWith("Couldn't delete the note")).toBeTruthy())
    await settled(write)
    expect(write().plan).toBeNull()
    expect(write().error).toBeNull()
  })
})

describe("useConfirmedWrite: a call whose answer never came", () => {
  const MAY_HAVE_WORKED = "It may have worked anyway. Check the current state before you try again."
  const lost = () => {
    throw new Error("Request timed out")
  }

  it("may have worked on the first call too, which writes on the person's yes in their chat app", async () => {
    const { result } = renderWrite(lost)
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(toastWith("Couldn't delete the note")).toBeTruthy())
    expect(toastWith("Couldn't delete the note")?.textContent).toContain(MAY_HAVE_WORKED)
    await settled(write)
  })

  it("may have worked after the person's yes, in the plan's dialog", async () => {
    const { result } = renderWrite((args: Record<string, unknown>) =>
      args.planToken === undefined ? planningDelete(args) : lost(),
    )
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(write().plan).not.toBeNull())
    act(() => write().confirm())
    await waitFor(() => expect(write().error).not.toBeNull())
    expect(describeError(write().error, "en").hint).toBe(MAY_HAVE_WORKED)
  })
})

describe("useConfirmedWrite: a write without a plan step", () => {
  it("runs on its one call and reports its answer, as useToolMutation does", async () => {
    const onSuccess = vi.fn()
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const { result } = renderWrite(() => ({ structuredContent: { success: true } }), {
      onSuccess,
      invalidateKeys: [["notes:list"]],
    })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledWith({ success: true }, { noteId: "n-1" }),
    )
    await settled(write)
    expect(sent()).toEqual([{ noteId: "n-1" }])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["notes:list"] })
    expect(toastWith("Note deleted")).toBeTruthy()
    expect(write().plan).toBeNull()
  })

  // A chat app that elicits asked the person within the plan's call and they said yes.
  it("reports the write of a plan the person's chat app ran on their yes", async () => {
    const onSuccess = vi.fn()
    const { result } = renderWrite(() => ({ structuredContent: DELETED }), { onSuccess })
    const write = await ready(result)
    act(() => write().run({ noteId: "n-1" }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(DELETED, { noteId: "n-1" }))
    expect(sent()).toEqual([{ noteId: "n-1" }])
  })
})

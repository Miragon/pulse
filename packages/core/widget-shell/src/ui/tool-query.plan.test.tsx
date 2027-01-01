// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { ReactNode } from "react"
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react"
import { useActionFeedback } from "./action-feedback.js"
import { describeError } from "./describe-error.js"
import { createTestQueryClient, TestViewHost, type HostAction } from "./test-view-host.js"
import { useToolMutation } from "./tool-query.js"

/**
 * `useToolMutation` runs a write that never plans, over `TestViewHost`. On 0.40.0 it took the
 * answer of a write's plan step for the write's own: a destructive registrar write answered
 * `{ status: "planned", planToken }`, nothing was sent, and the widget's `onSuccess` said it was
 * done (finding 1 of the starter exports audit). Here a plan fails the call: no `onSuccess`,
 * nothing invalidated, the person reads that nothing was sent, and the console and Details name
 * `useConfirmedWrite`, which runs the plan. Where the person's chat app asked them within the
 * call, its answers that ran nothing fail as `useConfirmedWrite`'s first call does.
 */

const TOOL = "notes_delete_note"
const TOKEN = "v1.plan.mac"
const PLAN = { tool: TOOL, targets: { noteId: "n-1" }, requests: [] }
const PLANNED = { structuredContent: { status: "planned", plan: PLAN, planToken: TOKEN } }
const DECLINED = { structuredContent: { status: "declined", plan: PLAN } }
const UNANSWERED = { resultType: "input_required", requestState: TOKEN }

type Args = { noteId: string }

let actions: HostAction[] = []
let client = createTestQueryClient()
const sent = () => actions.flatMap((action) => (action.type === "callTool" ? [action.args] : []))
const toastWith = (text: string) => screen.queryByText(text)?.closest('[data-slot="toast"]')

/** A widget's delete over `useToolMutation`, whose outcome its own toasts say. */
function renderDelete(answer: unknown, locale?: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestViewHost
      tools={{ [TOOL]: () => answer }}
      onHostAction={(action) => actions.push(action)}
      client={client}
      locale={locale}
    >
      {children}
    </TestViewHost>
  )
  return renderHook(
    () => ({
      toasts: useActionFeedback(),
      mutation: useToolMutation<unknown, Args>(TOOL, { invalidateKeys: [["notes:list"]] }),
    }),
    { wrapper },
  )
}

/** Runs the delete once the test host is ready (it waits for its locale), toasting its outcome. */
async function runDelete(answer: unknown, locale?: string) {
  const onSuccess = vi.fn()
  const onError = vi.fn<(error: Error) => void>()
  const { result } = renderDelete(answer, locale)
  await waitFor(() => expect(result.current).not.toBeNull())
  const { toasts, mutation } = result.current
  act(() =>
    mutation.mutate(
      { noteId: "n-1" },
      {
        onSuccess: () => {
          onSuccess()
          toasts.succeeded("Note deleted")
        },
        onError: (error) => {
          onError(error)
          toasts.failed("Couldn't delete the note", error)
        },
      },
    ),
  )
  await waitFor(() => expect(onSuccess.mock.calls.length + onError.mock.calls.length).toBe(1))
  return { onSuccess, error: onError.mock.calls[0]?.[0] }
}

let warn: MockInstance<typeof console.warn>

beforeEach(() => {
  actions = []
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  warn.mockRestore()
  client = createTestQueryClient()
})

describe("useToolMutation: a write's plan", () => {
  it("fails the call: no onSuccess, nothing invalidated, a toast that says nothing was sent", async () => {
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const { onSuccess, error } = await runDelete(PLANNED)

    expect(onSuccess).not.toHaveBeenCalled()
    expect(invalidate).not.toHaveBeenCalled()
    expect(toastWith("Note deleted")).toBeFalsy()
    expect(toastWith("Couldn't delete the note")?.textContent).toContain(
      "Nothing was sent because this view can't confirm the change. Make the change another way, and let whoever built this view know.",
    )
    expect(sent()).toEqual([{ noteId: "n-1" }])
    // The developer reads which hook runs the plan: on the console and under Details.
    expect(describeError(error, "en").details).toMatch(/useConfirmedWrite/)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/useConfirmedWrite/))
  })

  it.each([
    [
      "en",
      "Nothing was sent because this view can't confirm the change",
      "Make the change another way, and let whoever built this view know.",
    ],
    [
      "de",
      "Es wurde nichts gesendet, weil diese Ansicht die Änderung nicht bestätigen kann",
      "Nimm die Änderung auf einem anderen Weg vor und sag der Person Bescheid, die diese Ansicht gebaut hat.",
    ],
  ])("is worded in %s as a write that sent nothing", async (locale, title, hint) => {
    const { error } = await runDelete(PLANNED, locale)
    expect(describeError(error, locale)).toMatchObject({ kind: "planUnconfirmed", title, hint })
  })
})

describe("useToolMutation: a call whose answer never came", () => {
  it("fails as a write that may have worked, never as one to try again at once", async () => {
    // A thenable, so the call itself fails: what `runDelete` takes is else the tool's answer.
    const lost = { then: (_: unknown, fail: (error: Error) => void) => fail(new Error("gone")) }
    const { onSuccess } = await runDelete(lost)
    expect(onSuccess).not.toHaveBeenCalled()
    expect(toastWith("Couldn't delete the note")?.textContent).toContain(
      "It may have worked anyway. Check the current state before you try again.",
    )
  })
})

// A chat app whose client elicits asks the person within the call (W7 (c) of #842): their yes
// writes there, so the answer is the write's, and its other answers are useConfirmedWrite's too.
describe("useToolMutation where the person's chat app asked them", () => {
  it("resolves on their yes with the write's own answer, one that says declined included", async () => {
    const { onSuccess, error } = await runDelete({ structuredContent: { status: "declined" } })
    expect(onSuccess).toHaveBeenCalledOnce()
    expect(error).toBeUndefined()
    expect(toastWith("Note deleted")?.getAttribute("data-tone")).toBe("success")
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([
    ["said no", DECLINED, "planDeclined"],
    ["had the ask handed back", UNANSWERED, "planUnanswered"],
  ])(
    "fails the call where they %s, as useConfirmedWrite's first call does",
    async (_case, answer, kind) => {
      const invalidate = vi.spyOn(client, "invalidateQueries")
      const { onSuccess, error } = await runDelete(answer)

      expect(onSuccess).not.toHaveBeenCalled()
      expect(invalidate).not.toHaveBeenCalled()
      expect(describeError(error, "en").kind).toBe(kind)
      expect(sent()).toEqual([{ noteId: "n-1" }])
      // useConfirmedWrite meets the same answer in that chat app, so the console names no hook.
      expect(warn).not.toHaveBeenCalled()
    },
  )

  it("toasts an ask handed back: the person saw no question", async () => {
    await runDelete(UNANSWERED)
    expect(toastWith("Couldn't delete the note")?.textContent).toContain(
      "Nothing was sent because your chat app didn't ask you. Try again. If it happens again, make the change another way.",
    )
  })

  // On 0.40.0's useConfirmedWrite their no raised a red toast; the cockpit closes silently.
  it("says nothing on their no: the kit's failure toast takes it as a dismissed dialog", async () => {
    await runDelete(DECLINED)
    expect(document.querySelector('[data-slot="toast"]')).toBeNull()
  })
})

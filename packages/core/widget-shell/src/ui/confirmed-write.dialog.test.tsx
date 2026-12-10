// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { Button } from "@miragon/pulse-ui"
import { ConfirmDialog } from "./confirm-dialog.js"
import { useConfirmedWrite } from "./confirmed-write.js"
import { TestViewHost, type HostAction } from "./test-view-host.js"

/**
 * The widget the starter's add-widget skill shows for a registrar write that plans first: its
 * `ConfirmDialog` opens on the plan, shows what the plan says, and its confirm button sends the
 * plan's token. Rendered over `TestViewHost`, as a customer's widget test renders it.
 */

const TOOL = "notes_delete_note"
const TOKEN = "v1.plan.mac"

function DeleteNote({ note }: { note: { id: string; title: string } }) {
  const remove = useConfirmedWrite<{ noteId: string }>(TOOL, {
    feedback: { success: `Note ${note.title} deleted`, failure: `Couldn't delete ${note.title}` },
    invalidateKeys: [["notes:list"]],
  })
  const ids = Object.entries(remove.plan?.targets ?? {}).map(([name, id]): [string, string] => [
    name,
    String(id),
  ])
  return (
    <>
      <Button variant="toolbar" size="xs" onClick={() => remove.run({ noteId: note.id })}>
        Delete note
      </Button>
      <ConfirmDialog
        open={remove.plan !== null}
        onOpenChange={(open) => {
          if (!open) remove.dismiss()
        }}
        title="Delete this note?"
        description="The whole team loses it."
        target={[["Note", note.title], ...ids]}
        confirmLabel="Delete note"
        keepLabel="Keep note"
        destructive
        pending={remove.pending}
        error={remove.error}
        onConfirm={remove.confirm}
      />
    </>
  )
}

/** The note's delete: its plan without a token, its write with this one, a refusal with another. */
function deleteNote(args: Record<string, unknown>) {
  if (args.planToken === undefined) {
    const plan = { tool: TOOL, targets: { noteId: args.noteId }, requests: [] }
    return { structuredContent: { status: "planned", plan, planToken: TOKEN } }
  }
  if (args.planToken === TOKEN) return { structuredContent: { success: true } }
  return { isError: true, content: [{ type: "text", text: "[PLAN_TOKEN_EXPIRED] expired" }] }
}

function renderNote(tool: (args: Record<string, unknown>) => unknown, locale?: string) {
  const actions: HostAction[] = []
  render(
    <TestViewHost tools={{ [TOOL]: tool }} onHostAction={(a) => actions.push(a)} locale={locale}>
      <DeleteNote note={{ id: "n-1", title: "Release notes" }} />
    </TestViewHost>,
  )
  return () => actions.flatMap((action) => (action.type === "callTool" ? [action.args] : []))
}

afterEach(cleanup)

describe("a widget's ConfirmDialog on a write's plan", () => {
  it("opens on the plan with what it says, and writes on the person's yes", async () => {
    const sent = renderNote(deleteNote)
    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }))

    const dialog = await screen.findByRole("alertdialog")
    expect(dialog.textContent).toContain("Release notes")
    expect(dialog.textContent).toContain("noteId")
    expect(sent()).toEqual([{ noteId: "n-1" }])

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete note" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(await screen.findByText("Note Release notes deleted")).toBeTruthy()
    expect(sent()).toEqual([{ noteId: "n-1" }, { noteId: "n-1", planToken: TOKEN }])
  })

  it("sends nothing more where the person keeps the note", async () => {
    const sent = renderNote(deleteNote)
    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }))
    const dialog = await screen.findByRole("alertdialog")

    fireEvent.click(within(dialog).getByRole("button", { name: "Keep note" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(sent()).toEqual([{ noteId: "n-1" }])
    expect(screen.queryByText("Note Release notes deleted")).toBeNull()
  })

  it("closes on a refused plan, says in the view's language that nothing was sent, and plans anew", async () => {
    const refusing = (args: Record<string, unknown>) =>
      deleteNote(args.planToken === undefined ? args : { ...args, planToken: "v1.old.mac" })
    const sent = renderNote(refusing, "de")
    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }))
    const dialog = await screen.findByRole("alertdialog")

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete note" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    const toast = (await screen.findByText("Couldn't delete Release notes")).closest(
      '[data-slot="toast"]',
    )
    expect(toast?.textContent).toContain(
      "Es wurde nichts gesendet, weil der Plan nicht mehr gilt. Starte die Änderung noch mal für einen neuen Plan.",
    )
    expect(screen.queryByText("Note Release notes deleted")).toBeNull()

    // Starting the change again asks for a new plan, which its dialog shows.
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }))
    expect(await screen.findByRole("alertdialog")).toBeTruthy()
    expect(sent()).toEqual([
      { noteId: "n-1" },
      { noteId: "n-1", planToken: TOKEN },
      { noteId: "n-1" },
    ])
  })
})

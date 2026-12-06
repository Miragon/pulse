// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { OpenUserTask, TaskFormField } from "../../view-models.js"
import {
  Seeded,
  installWritePathHarness,
  instance,
  openTab,
  recorder,
  renderInstance,
  task,
  type Calls,
} from "../write-path.test-support.js"

// F111 (#696): the task form said a refused entry in one alert under the form, far from the field
// it meant and tied to none, left a variable added by hand out without a word when it had no name
// or no value, and showed a picked suggested value by its colour alone. Each entry the form refuses
// is said at its control now (the kit's `Field`: `aria-invalid`, the words read with it), the first
// one takes the focus, and a choice of values is a radio group whose checked value is read.

installWritePathHarness()

const RENDER = { timeout: 15_000 }

const field = (name: string, label: string, rest: Partial<TaskFormField> = {}): TaskFormField => ({
  name,
  label,
  source: "form-data",
  ...rest,
})

const REVIEW: OpenUserTask = {
  ...task("review", "Review invoice"),
  formSchema: {
    taskId: "review",
    fields: [
      field("reason", "Reason", { required: true }),
      field("amount", "Amount", { type: "Long" }),
      // An enum's values: the engine checks a submit against the ids, the form shows the names.
      field("decision", "Decision", {
        type: "String",
        suggestedValues: [
          { id: "approve", name: "Approve" },
          { id: "reject", name: "Reject" },
        ],
      }),
    ],
  },
}

async function openTheForm() {
  const calls: Calls = []
  renderInstance(Seeded, instance({ openTasks: [REVIEW] }), {
    ...recorder(calls, "engine_complete_task", () => ({ success: true, outcome: "completed" })),
  })
  openTab(/Tasks/)
  fireEvent.click(await screen.findByRole("button", { name: /^Complete/ }))
  await screen.findByRole("button", { name: "Complete task" })
  return calls
}

const send = () => fireEvent.click(screen.getByRole("button", { name: "Complete task" }))

/** The words a screen reader reads with a control: its `aria-describedby`, in order. */
function describedBy(control: HTMLElement): string {
  return (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
}

describe("the task form says a refused entry at its field (F111)", RENDER, () => {
  it("marks each field it refuses invalid, reads the words with it, focuses the first and sends nothing", async () => {
    const calls = await openTheForm()
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "4.2" } })
    send()

    const reason = screen.getByLabelText("Reason")
    const amount = screen.getByLabelText("Amount")
    await waitFor(() => expect(reason.getAttribute("aria-invalid")).toBe("true"))
    expect(describedBy(reason)).toContain("Pick a value for reason before you complete the task.")
    expect(amount.getAttribute("aria-invalid")).toBe("true")
    expect(describedBy(amount)).toContain("Invalid value for amount: expected Long.")
    expect(document.activeElement).toBe(reason)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(calls).toEqual([])

    // A changed entry drops its words until the next send checks it again.
    fireEvent.change(reason, { target: { value: "checked" } })
    expect(reason.hasAttribute("aria-invalid")).toBe(false)
  })

  it("refuses a variable added by hand without a name in words at its name, never sends without it", async () => {
    const calls = await openTheForm()
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "checked" } })
    fireEvent.click(screen.getByRole("button", { name: "Add variable" }))
    fireEvent.change(screen.getByLabelText("Variable value"), { target: { value: "x" } })
    send()

    const name = screen.getByLabelText("Variable name")
    // Sent without the entry, or refused at it: never the first.
    await waitFor(() =>
      expect(calls.length > 0 || name.getAttribute("aria-invalid") === "true").toBe(true),
    )
    expect(calls).toEqual([])
    expect(describedBy(name)).toBe("Name this variable, or remove it.")
    expect(document.activeElement).toBe(name)
    const added = screen.getByRole("group", { name: "Added variable 1" })
    expect(added.contains(name)).toBe(true)
    expect(within(added).getByRole("button", { name: "Remove added variable 1" })).toBeTruthy()
  })

  it("refuses a variable added by hand under a field's name at its name, never replaces the field", async () => {
    const calls = await openTheForm()
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "typed in the field" } })
    fireEvent.click(screen.getByRole("button", { name: "Add variable" }))
    const name = screen.getByLabelText("Variable name")
    fireEvent.change(name, { target: { value: "reason" } })
    fireEvent.change(screen.getByLabelText("Variable value"), {
      target: { value: "added by hand" },
    })
    send()

    // Sent with the field's entry replaced, or refused at the name: never the first.
    await waitFor(() =>
      expect(calls.length > 0 || name.getAttribute("aria-invalid") === "true").toBe(true),
    )
    expect(calls).toEqual([])
    expect(describedBy(name)).toBe(
      "The form has a field reason already. Rename this variable, or remove it.",
    )
    expect(document.activeElement).toBe(name)
    expect(screen.getByLabelText("Reason").hasAttribute("aria-invalid")).toBe(false)
  })

  it("offers suggested values as a radio group whose checked value a screen reader reads", async () => {
    await openTheForm()
    const decision = screen.getByRole("radiogroup", { name: "Decision" })
    const approve = within(decision).getByRole("radio", { name: "Approve" })
    expect(approve.getAttribute("aria-checked")).toBe("false")
    fireEvent.click(approve)
    expect(approve.getAttribute("aria-checked")).toBe("true")
    expect(
      within(decision).getByRole("radio", { name: "Reject" }).getAttribute("aria-checked"),
    ).toBe("false")
  })

  // #574: a choice showed and sent the value's name, which the engine refuses for an enum
  // ("Invalid value for enum form property: Approve"); it shows the name and sends the id.
  it("shows a value's name and submits its id", async () => {
    const calls = await openTheForm()
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "checked" } })
    const decision = screen.getByRole("radiogroup", { name: "Decision" })
    fireEvent.click(within(decision).getByRole("radio", { name: "Approve" }))
    send()

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual([
      "engine_complete_task",
      {
        taskId: "review",
        variables: {
          reason: { value: "checked", type: "String" },
          decision: { value: "approve", type: "String" },
        },
        engine: "prod",
      },
    ])
  })
})

// @vitest-environment happy-dom
/**
 * #605: a host may frame a view in a sandbox without allow-forms (test-host/host-sim.html does), and
 * there a form's submission is blocked before its event fires. The cockpit's forms hold no form:
 * the variable editor's Save and the task form's Complete send from their click, and Enter in an
 * entry does as Save or Complete would, nothing while they are disabled, their write pending.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { ComponentType } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_WIDGET_ACTIONS, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { TaskCompletion } from "../lib/shared/task-completion.js"
import type { TaskFormSchema } from "../view-models.js"
import { VariablesTable } from "./instance-sections.js"
import type { CompleteTaskArgs } from "./lib/complete-task.js"
import { useEngineAction } from "./lib/engine-action.js"
import { TaskCompleteForm } from "./task-complete-form.js"

const BEYOND_2_53 = "9007199254740993"

/** As the sandbox blocks it: a form's submission never reaches the view. */
const blockSubmission = (event: Event) => {
  event.preventDefault()
  event.stopImmediatePropagation()
}

beforeEach(() => document.addEventListener("submit", blockSubmission, true))

afterEach(() => {
  cleanup()
  document.removeEventListener("submit", blockSubmission, true)
})

/** The writes' fakes: each call's arguments, answered by `answer` (a write's success by default). */
function writeTools(answer: () => unknown = () => ({ success: true })) {
  const calls: Record<string, unknown>[] = []
  const write = (args: Record<string, unknown>) => {
    calls.push(args)
    return answer()
  }
  const tools = {
    [ENGINE_WIDGET_ACTIONS_DATA]: { allowedActions: [...ENGINE_WIDGET_ACTIONS] },
    engine_complete_task: write,
    engine_set_process_instance_variable: write,
  }
  return { calls, tools }
}

/** A write still in flight: its control stays disabled. */
const pending = () => new Promise(() => undefined)

const ORDER_FORM: TaskFormSchema = {
  taskId: "t-1",
  fields: [
    { name: "orderId", label: "Order id", type: "Long", source: "form-data" },
    { name: "approved", label: "Approved", type: "Boolean", source: "form-data" },
  ],
}

function renderTaskForm(tools: Record<string, unknown>) {
  const Form: ComponentType = () => {
    const action = useEngineAction<CompleteTaskArgs, TaskCompletion>({
      tool: "engine_complete_task",
      engine: "prod",
      target: (args) => args.taskId,
    })
    return (
      <TaskCompleteForm
        taskId="t-1"
        taskName="Approve invoice"
        engine="prod"
        formSchema={ORDER_FORM}
        action={action}
      />
    )
  }
  render(
    <TestViewHost tools={tools}>
      <Form />
    </TestViewHost>,
  )
}

async function enterOrderId(): Promise<HTMLElement> {
  await screen.findByRole("button", { name: "Complete task" })
  const entry = screen.getByRole("textbox", { name: /^Order id/ })
  fireEvent.change(entry, { target: { value: BEYOND_2_53 } })
  return entry
}

const ORDER_ID_SENT = { orderId: { value: BEYOND_2_53, type: "Long" } }

describe("the task form completes where a host blocks a form's submission (#605)", () => {
  it("Complete sends the form", async () => {
    const { calls, tools } = writeTools()
    renderTaskForm(tools)
    await enterOrderId()
    fireEvent.click(screen.getByRole("button", { name: "Complete task" }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ taskId: "t-1", variables: ORDER_ID_SENT })
  })

  it("Enter on a choice's segment sends nothing", async () => {
    const { calls, tools } = writeTools()
    renderTaskForm(tools)
    await enterOrderId()
    fireEvent.keyDown(screen.getByRole("radio", { name: "Yes" }), { key: "Enter" })
    expect(screen.getByRole("button", { name: "Complete task" })).toHaveProperty("disabled", false)
    expect(calls).toHaveLength(0)
  })

  it("Enter in an entry sends it, and does nothing while the completion is pending", async () => {
    const { calls, tools } = writeTools(pending)
    renderTaskForm(tools)
    const entry = await enterOrderId()
    fireEvent.keyDown(entry, { key: "Enter" })
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ variables: ORDER_ID_SENT })
    fireEvent.change(entry, { target: { value: "not a number" } })
    fireEvent.keyDown(entry, { key: "Enter" })
    expect(entry.getAttribute("aria-invalid")).not.toBe("true")
    expect(calls).toHaveLength(1)
  })
})

function renderOrderVariable(tools: Record<string, unknown>) {
  render(
    <TestViewHost tools={tools}>
      <VariablesTable
        variables={{ orderId: { value: 7, type: "Long" } }}
        instanceId="pi-1"
        engine="prod"
      />
    </TestViewHost>,
  )
}

async function editOrderId(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Edit orderId" }))
  const entry = screen.getByRole("textbox", { name: "Value of orderId" })
  fireEvent.change(entry, { target: { value: BEYOND_2_53 } })
  return entry
}

const ORDER_ID_SAVED = { variableName: "orderId", value: BEYOND_2_53, type: "Long" }

describe("the variable editor saves where a host blocks a form's submission (#605)", () => {
  it("Save writes the entry", async () => {
    const { calls, tools } = writeTools()
    renderOrderVariable(tools)
    await editOrderId()
    fireEvent.click(screen.getByRole("button", { name: "Save orderId" }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject(ORDER_ID_SAVED)
  })

  it("Enter in the entry writes it, and does nothing while the save is pending", async () => {
    const { calls, tools } = writeTools(pending)
    renderOrderVariable(tools)
    const entry = await editOrderId()
    fireEvent.keyDown(entry, { key: "Enter" })
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject(ORDER_ID_SAVED)
    fireEvent.change(entry, { target: { value: "not a number" } })
    fireEvent.keyDown(entry, { key: "Enter" })
    expect(entry.getAttribute("aria-invalid")).not.toBe("true")
    expect(calls).toHaveLength(1)
  })

  it("Enter that ends an input method's composition writes nothing", async () => {
    const { calls, tools } = writeTools()
    renderOrderVariable(tools)
    const entry = await editOrderId()
    fireEvent.keyDown(entry, { key: "Enter", isComposing: true })
    expect(screen.getByRole("button", { name: "Save orderId" })).toHaveProperty("disabled", false)
    expect(calls).toHaveLength(0)
  })
})

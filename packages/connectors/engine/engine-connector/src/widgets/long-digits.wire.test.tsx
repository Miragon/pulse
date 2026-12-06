// @vitest-environment happy-dom
/**
 * #605: a Long beyond ±2^53 that the cockpit's forms write reaches the engine with every digit.
 * Each form's call goes as a host sends it, as JSON, to the engine module's own tool, which writes
 * to a fake engine that records every request; a whole number beyond a Long's range is refused at
 * its control, `aria-invalid`, and nothing is sent; an Integer is refused beyond 2^53 as before.
 */

import { afterEach, describe, expect, it } from "vitest"
import type { ComponentType } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import type { TaskCompletion } from "../lib/shared/task-completion.js"
import { createPlugin } from "../plugin.js"
import { providerForEntry } from "../providers/index.js"
import { ENGINE_WIDGET_ACTIONS, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { TaskFormSchema, VariableValue } from "../view-models.js"
import { VariablesTable } from "./instance-sections.js"
import type { CompleteTaskArgs } from "./lib/complete-task.js"
import { useEngineAction } from "./lib/engine-action.js"
import { TaskCompleteForm } from "./task-complete-form.js"

/** Written as a JSON number, it would reach the engine as …992. */
const BEYOND_2_53 = "9007199254740993"
/** One past a Long's largest, 2^63 - 1, and one below its smallest, -2^63. */
const ABOVE_LONG = "9223372036854775808"
const BELOW_LONG = "-9223372036854775809"

type Locale = "en" | "de"

/** The fake engine's profile: every request under its REST root is answered here, no socket. */
const ENGINE = { id: "fake", baseUrl: "http://engine.test/engine-rest" }

/** A task without a process definition: the tool completes it without reading a diagram. */
const TASK = {
  id: "t-1",
  taskDefinitionKey: "review",
  processDefinitionId: null,
  delegationState: null,
  owner: null,
  assignee: "john",
}

interface EngineRequest {
  method: string
  path: string
  /** As the engine got it: the bytes keep every digit, which a body read as JSON would not. */
  body: string
}

const outerFetch = globalThis.fetch
let received: EngineRequest[] = []

afterEach(() => {
  cleanup()
  globalThis.fetch = outerFetch
  received = []
})

/**
 * The engine's side of the wire: it records each request and answers `GET /task/t-1` with the task,
 * any other with a write's 204. Not `startInProcessEngine`, which reads a body as JSON and whose
 * types come from a file that needs Node's, which the widgets' tsconfig keeps out.
 */
function startEngine() {
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    if (!request.url.startsWith(`${ENGINE.baseUrl}/`)) return await outerFetch(input, init)
    const path = request.url.slice(ENGINE.baseUrl.length)
    received.push({ method: request.method, path, body: await request.text() })
    if (request.method !== "GET" || path !== "/task/t-1") return new Response(null, { status: 204 })
    return new Response(JSON.stringify(TASK), { headers: { "Content-Type": "application/json" } })
  }
}

/**
 * The engine module's tools over the fake engine, called as a host calls them: the arguments as
 * JSON (a BigInt would not go), validated as the SDK validates them, the result as the server
 * answers; `calls` holds each call's arguments as they went.
 */
function moduleTools() {
  startEngine()
  const recording = recordingModuleServer()
  const registry = createEngineRegistry([ENGINE], (entry) =>
    providerForEntry(entry).createClient(entry, { type: "none" }),
  )
  createPlugin({ engines: [ENGINE], toolset: "operations" }, registry).register(recording.server)
  const calls: string[] = []
  const tool = (name: string) => async (args: Record<string, unknown>) => {
    const sent = JSON.stringify(args)
    calls.push(sent)
    const { config, call } = recording.tool(name)
    return await call((config.inputSchema as z.ZodObject).parse(JSON.parse(sent)))
  }
  const tools = {
    [ENGINE_WIDGET_ACTIONS_DATA]: { allowedActions: [...ENGINE_WIDGET_ACTIONS] },
    engine_complete_task: tool("engine_complete_task"),
    engine_set_process_instance_variable: tool("engine_set_process_instance_variable"),
  }
  return { calls, tools }
}

/** What the engine was asked to write: every request but a read. */
const writes = () => received.filter((request) => request.method !== "GET")

const ORDER_FORM: TaskFormSchema = {
  taskId: "t-1",
  fields: [{ name: "orderId", label: "Order id", type: "Long", source: "form-data" }],
}

function renderTaskForm(schema: TaskFormSchema, tools: Record<string, unknown>, locale?: Locale) {
  const Form: ComponentType = () => {
    const action = useEngineAction<CompleteTaskArgs, TaskCompletion>({
      tool: "engine_complete_task",
      engine: "fake",
      target: (args) => args.taskId,
    })
    return (
      <TaskCompleteForm
        taskId="t-1"
        taskName="Approve invoice"
        engine="fake"
        formSchema={schema}
        action={action}
      />
    )
  }
  render(
    <TestViewHost locale={locale} tools={tools}>
      <Form />
    </TestViewHost>,
  )
}

function renderVariables(
  variables: Record<string, VariableValue>,
  tools: Record<string, unknown>,
  locale?: Locale,
) {
  render(
    <TestViewHost locale={locale} tools={tools}>
      <VariablesTable variables={variables} instanceId="pi-1" engine="fake" />
    </TestViewHost>,
  )
}

/** Opens the editor of `name`, enters `entry` (unless it keeps the value read) and saves. */
async function saveVariable(name: string, entry?: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Edit ${name}` }))
  const input = screen.getByRole("textbox", { name: `Value of ${name}` })
  if (entry !== undefined) fireEvent.change(input, { target: { value: entry } })
  fireEvent.click(screen.getByRole("button", { name: `Save ${name}` }))
  return input
}

describe("the task form writes a Long beyond 2^53 with every digit", () => {
  it("sends a field's digits as a string of type Long, which the engine gets whole", async () => {
    const { calls, tools } = moduleTools()
    renderTaskForm(ORDER_FORM, tools)
    const field = await screen.findByRole("textbox", { name: /^Order id/ })
    fireEvent.change(field, { target: { value: BEYOND_2_53 } })
    fireEvent.click(await screen.findByRole("button", { name: "Complete task" }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(calls).toEqual([
      `{"taskId":"t-1","variables":{"orderId":{"value":"${BEYOND_2_53}","type":"Long"}},"engine":"fake"}`,
    ])
    expect(writes()[0]).toEqual({
      method: "POST",
      path: "/task/t-1/complete",
      body: `{"variables":{"orderId":{"value":"${BEYOND_2_53}","type":"Long"}}}`,
    })
  })

  it("sends a variable added by hand of type Long, negative, as its digits too", async () => {
    const { tools } = moduleTools()
    renderTaskForm({ taskId: "t-1", fields: [] }, tools)
    fireEvent.click(await screen.findByRole("button", { name: "Add variable" }))
    fireEvent.change(screen.getByRole("textbox", { name: "Variable name" }), {
      target: { value: "orderId" },
    })
    fireEvent.change(screen.getByRole("combobox", { name: "Variable type" }), {
      target: { value: "Long" },
    })
    fireEvent.change(screen.getByRole("textbox", { name: "Variable value" }), {
      target: { value: `-${BEYOND_2_53}` },
    })
    fireEvent.click(await screen.findByRole("button", { name: "Complete task" }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(writes()[0]?.body).toBe(
      `{"variables":{"orderId":{"value":"-${BEYOND_2_53}","type":"Long"}}}`,
    )
  })

  it("keeps a Long within 2^53 a number", async () => {
    const { calls, tools } = moduleTools()
    renderTaskForm(ORDER_FORM, tools)
    fireEvent.change(await screen.findByRole("textbox", { name: /^Order id/ }), {
      target: { value: "9007199254740991" },
    })
    fireEvent.click(await screen.findByRole("button", { name: "Complete task" }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(calls[0]).toContain(`"orderId":{"value":9007199254740991,"type":"Long"}`)
  })

  it.each([
    [
      "en",
      ABOVE_LONG,
      "Complete task",
      "orderId is outside the range of a Long, -9223372036854775808 to 9223372036854775807. " +
        "Enter a number in that range, then complete the task.",
    ],
    [
      "de",
      BELOW_LONG,
      "Aufgabe abschließen",
      "orderId liegt außerhalb des Wertebereichs von Long, -9223372036854775808 bis " +
        "9223372036854775807. Gib eine Zahl aus diesem Bereich ein und schließ die Aufgabe dann ab.",
    ],
  ] as const)(
    "%s: refuses %s at its field, which it marks invalid, and sends nothing",
    async (locale, entry, complete, words) => {
      const { calls, tools } = moduleTools()
      renderTaskForm(ORDER_FORM, tools, locale)
      const field = await screen.findByRole("textbox", { name: /^Order id/ })
      fireEvent.change(field, { target: { value: entry } })
      fireEvent.click(await screen.findByRole("button", { name: complete }))

      await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"))
      const error = document.getElementById(
        field.getAttribute("aria-describedby")?.split(" ").at(-1) ?? "",
      )
      expect(error?.textContent).toBe(words)
      expect(field).toHaveProperty("value", entry)
      expect(calls).toEqual([])
      expect(writes()).toEqual([])
    },
  )
})

describe("the variable editor writes a Long beyond 2^53 with every digit", () => {
  it("sends the digits entered as a string of type Long, which the engine gets whole", async () => {
    const { calls, tools } = moduleTools()
    renderVariables({ orderId: { value: 42, type: "Long" } }, tools)
    await saveVariable("orderId", BEYOND_2_53)

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(calls).toEqual([
      `{"processInstanceId":"pi-1","variableName":"orderId","value":"${BEYOND_2_53}",` +
        `"engine":"fake","type":"Long"}`,
    ])
    expect(writes()[0]).toEqual({
      method: "PUT",
      path: "/process-instance/pi-1/variables/orderId",
      body: `{"value":"${BEYOND_2_53}","type":"Long"}`,
    })
  })

  it("writes back a Long the reads return as its digits, unchanged", async () => {
    const { tools } = moduleTools()
    renderVariables({ orderId: { value: `-${BEYOND_2_53}`, type: "Long" } }, tools)
    await saveVariable("orderId")

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(writes()[0]?.body).toBe(`{"value":"-${BEYOND_2_53}","type":"Long"}`)
  })

  it.each([
    [
      "en",
      ABOVE_LONG,
      "Save orderId",
      "Outside the range of a Long, -9223372036854775808 to 9223372036854775807. " +
        "Enter a number in that range and save again.",
    ],
    [
      "de",
      BELOW_LONG,
      "orderId speichern",
      "Außerhalb des Wertebereichs von Long, -9223372036854775808 bis 9223372036854775807. " +
        "Gib eine Zahl aus diesem Bereich ein und speichere noch mal.",
    ],
  ] as const)(
    "%s: refuses %s at its entry, which it marks invalid, and sends nothing",
    async (locale, entry, save, words) => {
      const { calls, tools } = moduleTools()
      renderVariables({ orderId: { value: 42, type: "Long" } }, tools, locale)
      fireEvent.click(await screen.findByRole("button", { name: /orderId/ }))
      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: entry } })
      fireEvent.click(screen.getByRole("button", { name: save }))

      expect((await screen.findByRole("alert")).textContent).toBe(words)
      expect(input.getAttribute("aria-invalid")).toBe("true")
      expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
      expect(calls).toEqual([])
      expect(writes()).toEqual([])
    },
  )

  it("refuses an Integer beyond 2^53 as before, and sends one within as a number", async () => {
    const { calls, tools } = moduleTools()
    renderVariables({ count: { value: 42, type: "Integer" } }, tools)
    const input = await saveVariable("count", BEYOND_2_53)

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Invalid value: expected Integer. Fix the input and save again.",
    )
    expect(calls).toEqual([])
    fireEvent.change(input, { target: { value: "43" } })
    fireEvent.click(screen.getByRole("button", { name: "Save count" }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(writes()[0]?.body).toBe(`{"value":43,"type":"Integer"}`)
  })
})

// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createRoot, type Root } from "react-dom/client"
import { ViewRoot } from "./view-root.js"
import { createViewRuntime, type ViewRuntime, type ViewTransport } from "./view-runtime.js"
import type { ViewComponent } from "./views.js"

/**
 * #576 item 3: a host that sends no `ui/notifications/tool-input` leaves the view without its
 * call's arguments. Neither the stripped-result recovery nor Try again may then call the view's
 * tool with `{}`, which opens another place (the cockpit's engine picker) or fails the tool's input
 * schema: the view says it cannot load itself and asks for itself again in the chat. The REAL view
 * runtime over an in-memory SEP-1865 host, as in `view-root.test.tsx`.
 */

const VIEW_TOOL = "demo_show_rows"
const ROWS = { rows: ["a", "b"] }

interface Message {
  jsonrpc: "2.0"
  id?: string | number
  method?: string
  params?: Record<string, unknown>
  result?: unknown
}

function fakeHost() {
  const sent: Message[] = []
  const transport = {
    onmessage: undefined as ((message: Message) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    onerror: undefined as ((error: Error) => void) | undefined,
    start: () => Promise.resolve(),
    close: () => Promise.resolve(),
    send: (message: Message) => {
      sent.push(message)
      if (message.id !== undefined && message.method) {
        const result =
          message.method === "ui/initialize"
            ? {
                protocolVersion: message.params?.protocolVersion,
                hostInfo: { name: "fake-host", version: "1.0.0" },
                hostCapabilities: { serverTools: {}, updateModelContext: { text: {} } },
                hostContext: {},
              }
            : message.method === "tools/call"
              ? { content: [], structuredContent: ROWS }
              : {}
        queueMicrotask(() => transport.onmessage?.({ jsonrpc: "2.0", id: message.id, result }))
      }
      return Promise.resolve()
    },
  }
  return {
    transport: transport as unknown as ViewTransport,
    methods: () => sent.map((m) => m.method),
    toolCalls: () => sent.filter((m) => m.method === "tools/call"),
    modelContext: () =>
      sent.filter((m) => m.method === "ui/update-model-context").map((m) => JSON.stringify(m)),
    notify: (method: string, params: Record<string, unknown>) =>
      transport.onmessage?.({ jsonrpc: "2.0", method, params }),
  }
}

const RowsView: ViewComponent<{ rows: string[] }> = ({ data }) => (
  <output>{data.rows.join()}</output>
)

let reactRoot: Root | undefined
let runtime: ViewRuntime | undefined

async function mounted() {
  const host = fakeHost()
  runtime = createViewRuntime({ displayModes: ["inline"] }, { transport: host.transport })
  void runtime.connect()
  const container = document.createElement("div")
  container.id = "root"
  document.body.appendChild(container)
  reactRoot = createRoot(container)
  reactRoot.render(<ViewRoot name={VIEW_TOOL} view={RowsView as ViewComponent} runtime={runtime} />)
  await vi.waitFor(() => expect(host.methods()).toContain("ui/notifications/initialized"))
  return host
}

const text = () => document.body.textContent ?? ""
const NOTE =
  "The chat didn't pass on what this view shows, so it can't load it itself. Ask in the chat to open it again."

afterEach(async () => {
  reactRoot?.unmount()
  await runtime?.dispose()
  document.getElementById("root")?.remove()
})

describe("ViewRoot without the call's arguments (#576)", () => {
  it("never re-runs a stripped result with {}: it asks for the view again in the chat", async () => {
    const host = await mounted()
    // No tool-input: what claude.ai forwards, the model's text without structuredContent.
    host.notify("ui/notifications/tool-result", { content: [{ type: "text", text: "Two rows." }] })

    await vi.waitFor(() => expect(text()).toContain(NOTE))
    expect(document.querySelector("h1")?.textContent).toBe("This view couldn't be loaded")
    // Nothing to retry with, so no Try again.
    expect(document.querySelector("button")).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(host.toolCalls()).toEqual([])
    await vi.waitFor(() =>
      expect(host.modelContext().join()).toContain("the host passed it no arguments of the call"),
    )
  })

  // No Try again that could not run and would swap the engine's words for the note.
  it("keeps a failed call's words without its arguments, and offers no Try again", async () => {
    const host = await mounted()
    host.notify("ui/notifications/tool-result", {
      isError: true,
      content: [{ type: "text", text: "[503] down (engine prod)" }],
    })
    await vi.waitFor(() => expect(text()).toContain("Engine prod is unreachable (HTTP 503)"))
    expect(document.querySelector("h1")?.textContent).toBe("Engine prod is unreachable (HTTP 503)")
    expect(text()).toContain(NOTE)
    expect(document.querySelector("details")?.textContent).toContain("down (engine prod)")
    expect([...document.querySelectorAll("button")].map((b) => b.textContent)).not.toContain(
      "Try again",
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(host.toolCalls()).toEqual([])
    await vi.waitFor(() =>
      expect(host.modelContext().join()).toContain("without a retry button: the host passed"),
    )
  })

  it("re-runs with the arguments once they arrived, an empty set included", async () => {
    const host = await mounted()
    host.notify("ui/notifications/tool-input", { arguments: {} })
    host.notify("ui/notifications/tool-result", { content: [{ type: "text", text: "Two rows." }] })

    await vi.waitFor(() => expect(text()).toContain("a,b"))
    expect(host.toolCalls().map((m) => [m.params?.name, m.params?.arguments])).toEqual([
      [VIEW_TOOL, {}],
    ])
  })
})

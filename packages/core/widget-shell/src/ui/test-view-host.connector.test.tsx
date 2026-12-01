// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { cleanup, render, renderHook, screen } from "@testing-library/react"
import { SectionState } from "@miragon/pulse-ui"
import { describeError, isPermanentError } from "./describe-error.js"
import { useSectionRead } from "./page-reads/section-read.js"
import { TestViewHost, type HostAction, type TestViewHostProps } from "./test-view-host.js"
import { useViewHost } from "./view-host.js"

/**
 * The test host refuses a read that names another connector where a chat's host does: in a chat
 * (its default) before any fake runs, so a widget test fails as the view would in a chat, never
 * showing the fake of a tool of the same name. Off a chat the page's caller decides, so the fake
 * answers and the call's options are logged, and its `connector` is the page's own, which a
 * failure's words name as on the mounted page.
 */

afterEach(cleanup)

function hostWith(props: Omit<TestViewHostProps, "children"> = {}) {
  const { result } = renderHook(() => useViewHost(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <TestViewHost {...props}>{children}</TestViewHost>
    ),
  })
  return result.current
}

const NOT_CALLED =
  "A view in a chat reads its own server only, so crm_list_orders on Acme CRM was not called."

describe("TestViewHost and a call that names a connector", () => {
  it("off a chat logs a call's options where a page's read names them, and none where it names none", async () => {
    const actions: HostAction[] = []
    const host = hostWith({
      followUp: "none",
      tools: { t: { n: 1 } },
      onHostAction: (a) => actions.push(a),
    })
    expect(await host.callTool("t", { id: 1 }, { refresh: true, connector: "Shop" })).toMatchObject(
      { structuredContent: { n: 1 } },
    )
    await host.callTool("t", { id: 2 })
    expect(actions).toStrictEqual([
      {
        type: "callTool",
        name: "t",
        args: { id: 1 },
        options: { refresh: true, connector: "Shop" },
      },
      { type: "callTool", name: "t", args: { id: 2 } },
    ])
  })

  it("in a chat logs the call and refuses it before the fake runs, as the chat's host words it", async () => {
    const actions: HostAction[] = []
    const fake = vi.fn(() => ({ running: 3 }))
    const host = hostWith({
      tools: { crm_list_orders: fake },
      onHostAction: (a) => actions.push(a),
    })
    const refusal: unknown = await host
      .callTool("crm_list_orders", {}, { connector: "Acme CRM" })
      .catch((error: unknown) => error)
    expect(fake).not.toHaveBeenCalled()
    expect(actions).toStrictEqual([
      { type: "callTool", name: "crm_list_orders", args: {}, options: { connector: "Acme CRM" } },
    ])
    expect(isPermanentError(refusal)).toBe(true)
    expect(describeError(refusal, "en")).toMatchObject({
      kind: "otherConnector",
      title: "This view reads only its own server",
      details: NOT_CALLED,
    })
  })

  it("in a chat lets a call that names the view's own connector through, and refuses any other", async () => {
    const host = hostWith({ connector: "Acme CRM", tools: { crm_list_orders: { running: 3 } } })
    expect(await host.callTool("crm_list_orders", {}, { connector: "Acme CRM" })).toMatchObject({
      structuredContent: { running: 3 },
    })
    await expect(host.callTool("crm_list_orders", {}, { connector: "Shop" })).rejects.toThrow(
      "A view in a chat reads its own server only, so crm_list_orders on Shop was not called.",
    )
  })

  it("fails a section moved from a page in its place in a chat, never with the fake's answer", async () => {
    function Orders() {
      const section = useSectionRead(["orders"], (reader) =>
        reader.call("crm_list_orders", {}, { connector: "Acme CRM" }),
      )
      return (
        <SectionState state={section.state} onRetry={section.retry}>
          {(data) => <output>{JSON.stringify(data)}</output>}
        </SectionState>
      )
    }
    render(
      <TestViewHost tools={{ crm_list_orders: { running: 3 } }}>
        <Orders />
      </TestViewHost>,
    )
    expect(await screen.findByText("This view reads only its own server")).toBeTruthy()
    expect(screen.queryByText('{"running":3}')).toBeNull()
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  it("off a chat carries the page's own connector, which a chat's host leaves out", () => {
    expect(hostWith({ followUp: "none", connector: "Acme CRM" }).connector).toBe("Acme CRM")
    expect(hostWith({ followUp: "copy", connector: "Acme CRM" }).connector).toBe("Acme CRM")
    expect(hostWith({ connector: "Acme CRM" }).connector).toBeUndefined()
    expect(hostWith({ followUp: "none" })).not.toHaveProperty("connector")
  })

  it("off a chat names the page's own connector in a server's error, as the mounted page does", async () => {
    function Accounts() {
      const section = useSectionRead(["accounts"], (reader) => reader.call("crm_accounts"))
      return (
        <SectionState state={section.state} onRetry={section.retry}>
          {(data) => <output>{JSON.stringify(data)}</output>}
        </SectionState>
      )
    }
    const down = { isError: true, content: [{ type: "text", text: "[503] down" }] }
    render(
      <TestViewHost followUp="none" connector="Acme CRM" tools={{ crm_accounts: down }}>
        <Accounts />
      </TestViewHost>,
    )
    expect(await screen.findByText("Acme CRM is unreachable (HTTP 503)")).toBeTruthy()
  })
})

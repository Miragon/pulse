// @vitest-environment happy-dom
import { act, useEffect, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SectionState } from "@miragon/pulse-ui"
import { describeError, isPermanentError } from "./describe-error.js"
import { ExtAppsViewHost } from "./ext-apps-host.js"
import { fakeRuntime } from "./ext-apps-host.test-support.js"
import type { PageReader } from "./page-reads/page-reader.js"
import { useSectionRead } from "./page-reads/section-read.js"
import { useViewHost, type ViewHost } from "./view-host.js"
import { ViewProviders } from "./view-providers.js"
import type { ViewRuntime } from "./view-runtime.js"

/**
 * A view in a chat reads the server that shows it alone: a read that names another connector (a
 * section moved from a page that reads two servers) is refused before the host is asked, never
 * sent to this server's tool of the same name, and said in the kit's words as a refusal no retry
 * changes. A read that names none reaches the host as before, and so does one that names the
 * view's own server where its mount knows that server's name (`mountViews`' `connector`).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let reactRoot: Root | undefined

afterEach(async () => {
  await act(async () => reactRoot?.unmount())
  reactRoot = undefined
  document.body.innerHTML = ""
  document.documentElement.lang = ""
  vi.restoreAllMocks()
})

async function render(
  runtime: ViewRuntime,
  children: ReactNode,
  connector?: string,
): Promise<HTMLElement> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  reactRoot = createRoot(container)
  await act(async () => {
    reactRoot?.render(
      <ExtAppsViewHost runtime={runtime} connector={connector}>
        {children}
      </ExtAppsViewHost>,
    )
  })
  return container
}

const seen: { host?: ViewHost } = {}

function Probe() {
  const host = useViewHost()
  useEffect(() => {
    seen.host = host
  })
  return null
}

/** The host a view reads through, as the chat's adapter hands it. */
async function chatHost(runtime: ViewRuntime, connector?: string): Promise<ViewHost> {
  delete seen.host
  await render(runtime, <Probe />, connector)
  if (seen.host === undefined) throw new Error("the chat's host did not render")
  return seen.host
}

/** What the refusal says under Details: the tool and the connector it was not called on. */
const NOT_CALLED =
  "A view in a chat reads its own server only, so crm_list_orders on Acme CRM was not called."

/** The refusal of a read that names Acme CRM, as the chat's host rejects it. */
const refusalOf = (host: ViewHost): Promise<unknown> =>
  host.callTool("crm_list_orders", { open: true }, { connector: "Acme CRM" }).then(
    () => undefined,
    (error: unknown) => error,
  )

const textOf = (container: HTMLElement, id: string): string =>
  container.querySelector(`[data-testid="${id}"]`)?.textContent ?? ""

function Section({ id, read }: { id: string; read: (reader: PageReader) => Promise<unknown> }) {
  const section = useSectionRead([id], read)
  return (
    <div data-testid={id}>
      <SectionState state={section.state} onRetry={section.retry}>
        {(data) => <output>{JSON.stringify(data)}</output>}
      </SectionState>
    </div>
  )
}

describe("a chat's host and a read that names another connector", () => {
  it("refuses it before the host is asked, never this server's tool of the same name", async () => {
    const runtime = fakeRuntime()
    const host = await chatHost(runtime)
    await expect(
      host.callTool("crm_list_orders", { open: true }, { connector: "Acme CRM" }),
    ).rejects.toThrow(NOT_CALLED)
    expect(runtime.callTool).not.toHaveBeenCalled()
    // A read that names none reaches the host as before, with its signal.
    const { signal } = new AbortController()
    await host.callTool("crm_list_orders", { open: true }, { signal })
    expect(runtime.callTool).toHaveBeenCalledWith("crm_list_orders", { open: true }, signal)
  })

  it("lets a read that names the view's own server through, where its mount names it", async () => {
    const runtime = fakeRuntime()
    const host = await chatHost(runtime, "Acme CRM")
    const { signal } = new AbortController()
    await host.callTool("crm_list_orders", { open: true }, { connector: "Acme CRM", signal })
    expect(runtime.callTool).toHaveBeenCalledExactlyOnceWith(
      "crm_list_orders",
      { open: true },
      signal,
    )
    // Any other connector is still another server's.
    await expect(host.callTool("shop_orders", {}, { connector: "Shop" })).rejects.toThrow(
      "A view in a chat reads its own server only, so shop_orders on Shop was not called.",
    )
    expect(runtime.callTool).toHaveBeenCalledOnce()
  })

  it("is worded by the kit in English and German, as a refusal no retry changes", async () => {
    const refusal = await refusalOf(await chatHost(fakeRuntime()))
    expect(isPermanentError(refusal)).toBe(true)
    expect(describeError(refusal, "en")).toEqual({
      kind: "otherConnector",
      title: "This view reads only its own server",
      hint: "The data it needs is on another server, which it can't reach from here. Ask whoever runs this server.",
      details: NOT_CALLED,
    })
    expect(describeError(refusal, "de")).toMatchObject({
      kind: "otherConnector",
      title: "Diese Ansicht liest nur ihren eigenen Server",
      hint: "Die Daten, die sie braucht, liegen auf einem anderen Server, den sie von hier aus nicht erreicht. Frag die Person, die diesen Server betreibt.",
    })
    // A server's text that merely quotes the words is that server's failure, retried as such.
    expect(isPermanentError(new Error(NOT_CALLED))).toBe(false)
  })

  it("fails a page's section moved into a chat view in its place, with no Try again, while the others read", async () => {
    const runtime = fakeRuntime()
    runtime.callTool.mockResolvedValue({ structuredContent: { running: 3 } })
    const container = await render(
      runtime,
      <ViewProviders>
        <Section
          id="orders"
          read={(reader) => reader.call("crm_list_orders", {}, { connector: "Acme CRM" })}
        />
        <Section id="stats" read={(reader) => reader.call("stats")} />
      </ViewProviders>,
    )
    await vi.waitFor(() => expect(textOf(container, "stats")).toContain('{"running":3}'))
    await vi.waitFor(() =>
      expect(textOf(container, "orders")).toContain("This view reads only its own server"),
    )
    expect(textOf(container, "orders")).toContain("Ask whoever runs this server.")
    expect(textOf(container, "orders")).not.toContain("Try again")
    // Only the section that names no connector reached the host, once: the refusal is not retried.
    expect(runtime.callTool.mock.calls.map(([tool]) => tool)).toEqual(["stats"])
  })
})

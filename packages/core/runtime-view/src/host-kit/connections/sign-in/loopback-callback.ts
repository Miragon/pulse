import { once } from "node:events"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import {
  type CallbackProblem,
  callbackResult,
  type ExpectedCallback,
} from "@miragon/pulse-http/oauth"

export type CallbackOutcome = { readonly code: string } | CallbackProblem

interface Page {
  readonly status: number
  readonly text: string
}

const HOST = "127.0.0.1"
const PATH = "/callback"
const SIGNED_IN: Page = {
  status: 200,
  text: "Pulse received your sign-in. Close this tab and return to your editor.",
}
const FAILED: Page = {
  status: 400,
  text: "Pulse could not sign you in. Your editor says why; close this tab and sign in there again.",
}
const FOREIGN: Page = { status: 400, text: "This is not the callback of the sign-in Pulse runs." }
const TAKEN: Page = { status: 409, text: "Pulse already received the callback of this sign-in." }
const NOT_HERE: Page = { status: 404, text: "Pulse waits for its sign-in at /callback." }

export class LoopbackCallback {
  readonly outcome: Promise<CallbackOutcome>
  private readonly settle: (outcome: CallbackOutcome) => void
  private settled = false

  private constructor(
    private readonly server: Server,
    private readonly expected: ExpectedCallback,
  ) {
    let settle: (outcome: CallbackOutcome) => void = () => undefined
    this.outcome = new Promise((resolve) => {
      settle = resolve
    })
    this.settle = settle
  }

  static async listen(port: number, expected: ExpectedCallback): Promise<LoopbackCallback> {
    const server = createServer()
    const callback = new LoopbackCallback(server, expected)
    server.on("request", (request: IncomingMessage, response: ServerResponse) => {
      LoopbackCallback.reply(response, callback.answer(request))
    })
    server.listen(port, HOST)
    await once(server, "listening")
    return callback
  }

  redirectUri(): string {
    const { port } = this.server.address() as AddressInfo
    return `http://${HOST}:${String(port)}${PATH}`
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve()
      })
      this.server.closeAllConnections()
    })
  }

  private answer(request: IncomingMessage): Page {
    const url = new URL(request.url ?? "/", `http://${HOST}`)
    if (request.method !== "GET" || url.pathname !== PATH) {
      return NOT_HERE
    }
    if (this.settled) {
      return TAKEN
    }
    const outcome = callbackResult(url.searchParams, this.expected)
    if ("problem" in outcome && outcome.problem === "state") {
      return FOREIGN
    }
    this.settled = true
    this.settle(outcome)
    return "code" in outcome ? SIGNED_IN : FAILED
  }

  private static reply(response: ServerResponse, page: Page): void {
    response.writeHead(page.status, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    })
    response.end(`${page.text}\n`)
  }
}

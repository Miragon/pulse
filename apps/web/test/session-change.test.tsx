// @vitest-environment happy-dom
import { act, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { catalogs } from "../src/messages/index.js"
import { settled, start, stopPage, type Server } from "./page.test-support.js"

/**
 * A page whose session a sign-in in another tab replaced, between the page's read of its session
 * and its calls: the server refuses the page's earlier CSRF token (`session_changed`). Under the
 * same name the page goes on with the current session's token; under another the frame's notice
 * says what happened and offers a reload, never "Access denied"; its sign-out signs out the
 * session the browser holds. A notice of an ended or a changed session goes once a call goes
 * through on the renewed session.
 */

afterEach(stopPage)

const CHANGED = {
  code: "session_changed",
  message: "Refused: the page's CSRF token is an earlier session's.",
}

/**
 * The server after the other tab's sign-in as `name`: the page's read of its session found csrf-1,
 * every read after it finds csrf-2, and the routes refuse any token but csrf-2; what each route
 * was sent is recorded.
 */
function replacedBy(name: string) {
  const sent = {
    reads: 0,
    calls: [] as (string | undefined)[],
    logouts: [] as (string | undefined)[],
  }
  const server: Server = {
    session: () => {
      sent.reads += 1
      const csrf = sent.reads === 1 ? "csrf-1" : "csrf-2"
      return Response.json({ name: sent.reads === 1 ? "Alice Adams" : name, csrf, expiresAt: 0 })
    },
    call: (_body, _signal, csrf) => {
      sent.calls.push(csrf)
      return csrf === "csrf-2" ? undefined : Response.json(CHANGED, { status: 403 })
    },
    logout: (csrf) => {
      sent.logouts.push(csrf)
      return csrf === "csrf-2"
        ? Response.json({ location: "https://idp.example/logout" })
        : Response.json(CHANGED, { status: 403 })
    },
  }
  return { server, sent }
}

describe("a page whose session another tab's sign-in replaced", () => {
  it("goes on with the current session's token under the same name, and says nothing of it", async () => {
    const { server, sent } = replacedBy("Alice Adams")
    await start("/app/boards/invoices", server)
    await settled()
    expect(screen.getByTestId("view").textContent).toBe("Hi")
    expect(screen.queryByRole("status")).toBeNull()
    // One read of the session for the calls that met the change; each sent once more, with csrf-2.
    expect(sent.reads).toBe(2)
    expect(sent.calls.filter((csrf) => csrf === "csrf-1").length).toBeGreaterThan(0)
    expect(sent.calls.at(-1)).toBe("csrf-2")
  })

  it.each(["en", "de"] as const)(
    "says so under another name and offers a reload, never Access denied (%s)",
    async (lang) => {
      document.documentElement.lang = lang
      const { server } = replacedBy("Bob Brown")
      const env = await start("/app/boards/invoices", server)
      await settled()
      const words = catalogs[lang]
      const notice = screen.getByRole("status")
      expect(notice.textContent).toContain(words["notice.changed.title"])
      expect(notice.textContent).toContain(words["notice.changed.detail"])
      expect(document.body.textContent).not.toMatch(/denied access|verweigert den Zugriff/)
      const reload = screen.getByRole("button", { name: words["notice.reload"] })
      expect(reload.querySelector("svg")).toBeNull()
      fireEvent.click(reload)
      expect(env.reload).toHaveBeenCalledOnce()
    },
  )

  it("signs out the session the browser holds, its token read again", async () => {
    const { server, sent } = replacedBy("Bob Brown")
    const env = await start("/app/boards/invoices", server)
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }))
    await settled()
    expect(sent.logouts).toEqual(["csrf-1", "csrf-2"])
    expect(env.assign).toHaveBeenCalledWith("https://idp.example/logout")
  })
})

/** The navigation's entry to the start page, whose screen calls the server again. */
const startEntry = () => within(screen.getByRole("banner")).getByRole("link", { name: "Start" })

describe("a page whose notice a renewed session outdates", () => {
  it("withdraws that the session ended once a call goes through on the session another tab signed in", async () => {
    let ended = true
    let reads = 0
    const server: Server = {
      session: () => {
        reads += 1
        return Response.json({ name: "Alice Adams", csrf: `csrf-${String(reads)}`, expiresAt: 0 })
      },
      call: (_body, _signal, csrf) => {
        if (ended) return Response.json({ code: "signed_out", message: "No." }, { status: 401 })
        return csrf === "csrf-2" ? undefined : Response.json(CHANGED, { status: 403 })
      },
    }
    await start("/app/boards/invoices", server)
    await settled()
    expect(screen.getByRole("status").textContent).toContain("Your session has ended")
    // Alice signs in again in another tab: this tab's next call renews its token and goes through.
    ended = false
    await act(async () => fireEvent.click(startEntry()))
    await settled()
    expect(reads).toBe(2)
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("withdraws that the session changed once its read, failed before, renews it", async () => {
    let reads = 0
    const server: Server = {
      session: () => {
        reads += 1
        if (reads === 2) return new Response("busy", { status: 502 })
        return Response.json({ name: "Alice Adams", csrf: `csrf-${String(reads)}`, expiresAt: 0 })
      },
      call: (_body, _signal, csrf) =>
        csrf === "csrf-3" ? undefined : Response.json(CHANGED, { status: 403 }),
    }
    await start("/app/boards/invoices", server)
    await settled()
    expect(screen.getByRole("status").textContent).toContain("You signed in again in another tab")
    await act(async () => fireEvent.click(startEntry()))
    await settled()
    expect(reads).toBe(3)
    expect(screen.queryByRole("status")).toBeNull()
  })
})

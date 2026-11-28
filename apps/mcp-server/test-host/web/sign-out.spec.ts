import { expect, test, type Page } from "@playwright/test"
import {
  expectNoAxeFinding,
  idpRecord,
  originOf,
  signIn,
  WEB_CLIENT_ID,
  type Deployment,
} from "./web-sim.js"

/**
 * The sign-out per kind of identity provider, on the real server: with its session it hands the
 * provider's end of its session the sign-in's ID token as the hint, which no page reads; without
 * one it goes to the provider only where the provider's kind ends a session without a hint
 * (Keycloak, Entra ID), and behind the generic OpenID Connect provider (ADFS here, Okta alike) it
 * ends the Pulse session alone and the signed-out page says the provider's may go on.
 */

const SESSION_COOKIE = "__Host-pulse-session"

/** Every answer the page got from the server's own routes under /app, as text. */
function answersOf(page: Page, origin: string): Promise<string>[] {
  const answers: Promise<string>[] = []
  page.on("response", (response) => {
    const url = new URL(response.url())
    if (url.origin === origin && url.pathname.startsWith("/app/a")) {
      answers.push(response.text().catch(() => ""))
    }
  })
  return answers
}

/** The page's sign-out by its own button, up to the signed-out page. */
async function signOut(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Sign out" }).click()
  await page.waitForURL((url) => url.pathname === "/app/signed-out")
}

test.describe("a sign-out with its session", () => {
  test("hands Keycloak the ID token as the hint, which no page and no script reads", async ({
    page,
    context,
  }) => {
    const answers = answersOf(page, originOf())
    const session = await signIn(page)
    await expect(page.getByRole("heading", { level: 1, name: "All engines" })).toBeVisible({
      timeout: 15_000,
    })
    await signOut(page)
    await expect(page.getByRole("heading", { name: "You signed out" })).toBeVisible()
    const record = await idpRecord()
    const [ending] = record.endedSessions.filter((one) => one.sid === session)
    expect(ending).toMatchObject({ clientId: WEB_CLIENT_ID, idTokenHint: expect.any(String) })
    const hint = String(ending.idTokenHint)
    expect(record.issued.id).toContain(hint)
    // The session's read, the calls and the sign-out's answer: none carries it.
    for (const answer of await Promise.all(answers)) expect(answer).not.toContain(hint)
    expect(await page.evaluate(() => document.cookie)).toBe("")
    const left = (await context.cookies(originOf())).map((cookie) => cookie.name)
    expect(left).not.toContain("__Host-pulse-signout")
  })
})

test.describe("a sign-out after the session ended, per kind of provider", () => {
  /**
   * Signs in at `deployment`, then ends the session in the browser, the page left on screen: once
   * the page's reads are done, since each renews the deployment's short token and sets the cookie
   * again.
   */
  async function endedAt(page: Page, deployment: Deployment): Promise<string> {
    const session = await signIn(page, "/app", { deployment })
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 })
    await page.waitForLoadState("networkidle")
    await page.context().clearCookies({ name: SESSION_COOKIE })
    const status = await page.evaluate(async () => (await fetch("/app/api/session")).status)
    expect(status).toBe(401)
    return session
  }

  test("behind the generic OpenID Connect provider ends the Pulse session alone, and says so", async ({
    page,
  }) => {
    const session = await endedAt(page, "adfs")
    await signOut(page)
    expect(new URL(page.url()).search).toBe("?reason=signed_out_local")
    await expect(page.getByRole("heading", { name: "You signed out of Pulse" })).toBeVisible()
    await expect(page.getByText("Your sign-in at your identity provider may go on.")).toBeVisible()
    await expectNoAxeFinding(page)
    const record = await idpRecord("adfs")
    expect(record.endedSessions.filter((one) => one.sid === session)).toEqual([])
  })

  test("at Entra ID ends the tenant's session all the same, without a hint", async ({ page }) => {
    const session = await endedAt(page, "entra")
    await signOut(page)
    await expect(page.getByRole("heading", { name: "You signed out" })).toBeVisible()
    const record = await idpRecord("entra")
    expect(record.endedSessions.filter((one) => one.sid === session)).toEqual([
      {
        clientId: WEB_CLIENT_ID,
        postLogoutRedirectUri: `${originOf("entra")}/app/signed-out`,
        sid: session,
      },
    ])
  })
})

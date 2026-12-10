import { expect, test, type Page } from "@playwright/test"
import { HEALTHY_ENGINE } from "../engines.js"
import {
  ALICE,
  BOB,
  chooseUser,
  expectNoAxeFinding,
  idpRecord,
  sectionEntry,
  originOf,
  signIn,
  WEB_CLIENT_ID,
} from "./web-sim.js"

/**
 * The web app in several tabs of one browser, on the real server: sign-ins side by side each come
 * back to their page (a login cookie per sign-in under way), a tab whose session a sign-in in
 * another tab replaced goes on with the current session under the same name and offers a reload
 * under another, never "Access denied", withdrawing its notice that the session ended once a call
 * goes through on the renewed one, and a sign-out after the session ended still ends the identity
 * provider's session.
 */

const SESSION_COOKIE = "__Host-pulse-session"
const LOGIN_COOKIE = "__Host-pulse-login"
const JOBS_PAGE = `/app/engines/${HEALTHY_ENGINE}/jobs`
const INCIDENTS_PAGE = `/app/engines/${HEALTHY_ENGINE}/incidents`
/** How a view words a refusal of access (HTTP 403), which a valid session never meets. */
const DENIED = /denied access|Access denied/

/** The answers of the API that refused a call of the page with 403, from now on. */
function forbidden(page: Page): number[] {
  const refused: number[] = []
  page.on("response", (response) => {
    const { pathname } = new URL(response.request().url())
    if (pathname === "/app/api/call" && response.status() === 403) refused.push(response.status())
  })
  return refused
}

/** Signs in again in `tab` as `username`, while a session holds, back to the start page. */
async function signInAgain(tab: Page, username: string): Promise<void> {
  await tab.goto(`${originOf()}/app/auth/login?return=%2Fapp`)
  await chooseUser(tab, username)
  await tab.waitForURL(`${originOf()}/app`)
  await expect(
    tab.getByText(`Signed in as ${username === BOB.username ? BOB.name : ALICE.name}`),
  ).toBeAttached({ timeout: 15_000 })
}

test.describe("sign-ins in two tabs", () => {
  test("side by side both come back to their pages, each with a login cookie of its own until then", async ({
    context,
  }) => {
    const [one, two] = [await context.newPage(), await context.newPage()]
    await one.goto(`${originOf()}${JOBS_PAGE}`)
    await two.goto(`${originOf()}/app`)
    await expect(two.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible()
    const logins = (await context.cookies(originOf())).filter((cookie) =>
      cookie.name.startsWith(LOGIN_COOKIE),
    )
    expect(logins.length).toBeGreaterThan(0)
    for (const cookie of logins) {
      expect(cookie).toMatchObject({ path: "/", httpOnly: true, secure: true, sameSite: "Lax" })
    }

    // The first tab's sign-in finishes first, then the second's: each comes back to its page.
    await chooseUser(one)
    await expect(one).toHaveURL(`${originOf()}${JOBS_PAGE}`, { timeout: 15_000 })
    await chooseUser(two)
    await expect(two).toHaveURL(`${originOf()}/app`, { timeout: 15_000 })
    await expect(two.getByRole("heading", { level: 1, name: "All engines" })).toBeVisible({
      timeout: 15_000,
    })
    const jobs = one.getByRole("region", { name: "Jobs", exact: true })
    await expect(jobs.getByText("Card declined").first()).toBeVisible({ timeout: 15_000 })
    for (const tab of [one, two]) {
      await expect(tab.getByText("Sign-in didn't work")).toHaveCount(0)
    }
    expect(logins.map((cookie) => cookie.name.split(".").length)).toEqual([2, 2])
    const left = await context.cookies(originOf())
    expect(left.filter((cookie) => cookie.name.startsWith(LOGIN_COOKIE))).toEqual([])
  })
})

test.describe("a tab whose session a sign-in in another tab replaced", () => {
  test("goes on with the current session under the same name, and offers a reload under another", async ({
    page,
    context,
  }) => {
    await signIn(page, JOBS_PAGE)
    const jobs = page.getByRole("region", { name: "Jobs", exact: true })
    await expect(jobs.getByText("Card declined").first()).toBeVisible({ timeout: 15_000 })
    const refused = forbidden(page)
    const other = await context.newPage()

    // The same person signs in again in the other tab: this tab's next reads go through.
    await signInAgain(other, ALICE.username)
    await sectionEntry(page, "Incidents").click()
    await expect(page.getByText(`No open incidents on ${HEALTHY_ENGINE}.`)).toBeVisible({
      timeout: 15_000,
    })
    expect(refused.length).toBeGreaterThan(0)
    await expect(page.getByText(DENIED)).toHaveCount(0)
    await expect(page.getByText("You signed in again in another tab")).toHaveCount(0)

    // Someone else signs in there: this tab says what happened at its next read (a Refresh of the
    // engine's incidents, the page's incident screen since #671 S7b), and a reload shows that
    // session.
    await signInAgain(other, BOB.username)
    await page.getByRole("button", { name: "Refresh" }).click()
    await expect(page.getByText("You signed in again in another tab")).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText(DENIED)).toHaveCount(0)
    await expect(page.getByText("Your session has ended")).toHaveCount(0)
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0)
    await expectNoAxeFinding(page)
    await page.getByRole("button", { name: "Reload page" }).click()
    await expect(page.getByText(`Signed in as ${BOB.name}`)).toBeAttached({ timeout: 15_000 })
    await expect(page.getByText("You signed in again in another tab")).toHaveCount(0)
    expect(page.url()).toBe(`${originOf()}${INCIDENTS_PAGE}`)
  })
})

test.describe("a tab that said its session ended", () => {
  test("withdraws it once a call goes through on the session another tab signed in", async ({
    page,
    context,
  }) => {
    await signIn(page, JOBS_PAGE)
    const jobs = page.getByRole("region", { name: "Jobs", exact: true })
    await expect(jobs.getByText("Card declined").first()).toBeVisible({ timeout: 15_000 })
    // The session ends in the browser: the next call finds it gone, and the frame says so.
    await context.clearCookies({ name: SESSION_COOKIE })
    await page.getByRole("button", { name: "Refresh" }).click()
    await expect(page.getByText("Your session has ended")).toBeVisible({ timeout: 15_000 })
    // The same person signs in again in another tab: this tab's next call renews and goes through.
    await signInAgain(await context.newPage(), ALICE.username)
    await sectionEntry(page, "Incidents").click()
    await expect(page.getByText(`No open incidents on ${HEALTHY_ENGINE}.`)).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText("Your session has ended")).toHaveCount(0)
    await expect(page.getByText(DENIED)).toHaveCount(0)
  })
})

test.describe("a sign-out after the session ended", () => {
  test("still ends the identity provider's session, and /app asks to sign in there again", async ({
    page,
    context,
  }) => {
    const session = await signIn(page)
    await expect(page.getByRole("heading", { level: 1, name: "All engines" })).toBeVisible({
      timeout: 15_000,
    })
    // The session ends in the browser (another tab signed out, or it ran out): the page stays.
    await context.clearCookies({ name: SESSION_COOKIE })
    await page.getByRole("button", { name: "Sign out" }).click()
    await page.waitForURL((url) => url.pathname === "/app/signed-out")
    await expect(page.getByRole("heading", { name: "You signed out" })).toBeVisible()
    const { endedSessions } = await idpRecord()
    expect(endedSessions.filter((ending) => ending.sid === session)).toEqual([
      expect.objectContaining({
        clientId: WEB_CLIENT_ID,
        postLogoutRedirectUri: `${originOf()}/app/signed-out`,
      }),
    ])
    await page.goto(`${originOf()}/app`)
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible()
  })
})

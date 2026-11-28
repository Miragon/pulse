// @vitest-environment happy-dom
import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { WEB_PROVIDERS } from "@miragon/pulse-widget-shell/widgets"
import { catalogs } from "../src/messages/index.js"
import { routeOf } from "../src/router/routes.js"
import { start, stopPage } from "./page.test-support.js"

/**
 * The signed-out page after a sign-out that ended the Pulse session alone (`signed_out_local`):
 * it names the identity provider where the server's provider is one the page knows by its key in
 * the query, and says "your identity provider" otherwise, never a name a link made up.
 */

afterEach(stopPage)

const at = (url: string) => {
  const { pathname, search } = new URL(url, "http://localhost")
  return routeOf({ pathname, search })
}

describe("the signed-out page's identity provider", () => {
  it("is read off the query where it is one the page knows, else none", () => {
    for (const provider of Object.keys(WEB_PROVIDERS)) {
      expect(at(`/app/signed-out?reason=signed_out_local&idp=${provider}`)).toEqual({
        kind: "signed-out",
        reason: "signed_out_local",
        provider,
      })
    }
    for (const query of ["", "&idp=", "&idp=okta", "&idp=Keycloak", "&idp=toString"]) {
      expect(at(`/app/signed-out?reason=signed_out_local${query}`), query).toEqual({
        kind: "signed-out",
        reason: "signed_out_local",
      })
    }
  })

  it.each([
    ["en", "entra", "Your sign-in at Microsoft Entra ID may go on."],
    ["de", "auth0", "Deine Anmeldung bei Auth0 läuft womöglich weiter."],
    ["en", undefined, "Your sign-in at your identity provider may go on."],
    ["de", undefined, "Deine Anmeldung bei deinem Identitätsanbieter läuft womöglich weiter."],
  ] as const)("says in %s that the sign-in at %s may go on", async (lang, provider, words) => {
    document.documentElement.lang = lang
    const query = provider === undefined ? "" : `&idp=${provider}`
    const env = await start(`/app/signed-out?reason=signed_out_local${query}`)
    const heading = screen.getByRole("heading", { level: 1 })
    expect(heading.textContent).toBe(catalogs[lang]["signedOut.signed_out_local.title"])
    expect(document.body.textContent).toContain(words)
    expect(document.body.textContent).not.toContain("{provider}")
    expect(env.fetch).not.toHaveBeenCalled()
  })

  it("leaves the words of every other reason as they are", async () => {
    await start("/app/signed-out?reason=signed_out&idp=keycloak")
    expect(document.body.textContent).toContain(catalogs.en["signedOut.signed_out.description"])
    expect(document.body.textContent).not.toContain("Keycloak")
  })
})

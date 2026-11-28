import { describe, expect, it } from "vitest"
import { isNormalTarget } from "../http-edge.js"
import {
  isSignedOutReason,
  isWebProvider,
  SIGNED_OUT_REASONS,
  WEB_CODES,
  WEB_CSRF_HEADER,
  WEB_PATHS,
  WEB_PROVIDERS,
  WEB_QUERY,
} from "./web.js"

describe("the web app's paths", () => {
  it("lie under /app, each in the normal form the listener lets through", () => {
    for (const [name, path] of Object.entries(WEB_PATHS)) {
      expect(path === "/app" || path.startsWith("/app/"), name).toBe(true)
      expect(isNormalTarget(path), name).toBe(true)
    }
  })

  it("name each route once", () => {
    const paths = Object.values(WEB_PATHS)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it("keep the sign-in under /app/auth and the page's API under /app/api", () => {
    expect([WEB_PATHS.login, WEB_PATHS.callback, WEB_PATHS.logout, WEB_PATHS.endSession]).toEqual([
      "/app/auth/login",
      "/app/auth/callback",
      "/app/auth/logout",
      "/app/auth/end-session",
    ])
    expect([WEB_PATHS.session, WEB_PATHS.call]).toEqual(["/app/api/session", "/app/api/call"])
    expect(WEB_PATHS.signedOut).toBe("/app/signed-out")
    expect(WEB_PATHS.assets).toBe("/app/assets")
  })
})

describe("the web app's wire words", () => {
  it("name the query parameters, the CSRF header and the refusal codes", () => {
    expect(WEB_QUERY).toEqual({ returnTo: "return", reason: "reason", provider: "idp" })
    expect(WEB_CSRF_HEADER).toBe("x-pulse-csrf")
    expect(Object.values(WEB_CODES)).toEqual([
      "signed_out",
      "session_changed",
      "WEB_NOT_FOR_PAGES",
      "WEB_READ_ONLY",
    ])
  })

  it("know every signed-out reason and nothing else", () => {
    expect(SIGNED_OUT_REASONS).toEqual([
      "denied",
      "expired",
      "failed",
      "audience",
      "signed_out",
      "unavailable",
      "signed_out_local",
    ])
    for (const reason of SIGNED_OUT_REASONS) expect(isSignedOutReason(reason)).toBe(true)
    for (const value of ["", "Denied", "error", undefined, null, 1, ["denied"]]) {
      expect(isSignedOutReason(value), String(value)).toBe(false)
    }
  })
})

describe("the identity providers the signed-out page names", () => {
  it("are a closed set of keys, each with the name the provider goes by", () => {
    expect(WEB_PROVIDERS).toEqual({
      keycloak: "Keycloak",
      entra: "Microsoft Entra ID",
      auth0: "Auth0",
      workos: "WorkOS",
      "better-auth": "Better Auth",
      convex: "Convex",
    })
    for (const key of Object.keys(WEB_PROVIDERS)) expect(isWebProvider(key), key).toBe(true)
    for (const value of ["", "Keycloak", "okta", "toString", "hasOwnProperty", undefined, 1]) {
      expect(isWebProvider(value), String(value)).toBe(false)
    }
  })
})

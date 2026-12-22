/**
 * The log of writes through `run()`: the line a write leaves before it goes out and the one that
 * settles it, what neither ever holds, where the file is, and that a log that cannot be written
 * changes nothing about the command.
 */

import { describe, expect, it } from "vitest"
import { jwtWith, NOW_S, VALID_CLAIMS } from "../../test/support/bearer.js"
import { errorOf } from "../../test/support/cli-operation.js"
import {
  BASE_URL,
  connectionRefused,
  connectionReset,
  engineError,
  fakeServer,
  type FakeServer,
  gatewayTimeout,
  json,
  noAnswer,
  noContent,
} from "../../test/support/fake-fetch.js"
import {
  CONFIG_PATH,
  execute,
  fakeRuntime,
  type FakeRuntimeOptions,
  fileText,
} from "../../test/support/fake-runtime.js"
import { VERSION } from "../version.js"
import { run } from "./run.js"

const LOG = "/home/tester/.config/pulse-cli/writes.jsonl"
const EXECUTE = ["job", "execute", "j1"] as const
const PATH = "/job/j1/execute"

type Line = Readonly<Record<string, unknown>>

const parsed = (text: string | undefined): Line[] =>
  (text ?? "")
    .split("\n")
    .slice(0, -1)
    .map((line) => JSON.parse(line) as Line)

async function cli(args: readonly string[], server: FakeServer, options: FakeRuntimeOptions = {}) {
  const result = await execute(run, args, fakeRuntime({ fetch: server.fetch, ...options }))
  return { ...result, requests: server.requests, log: fileText(result.runtime, LOG) }
}

const engine = (reply: () => Response | Promise<Response> = noContent) =>
  fakeServer().on("POST", PATH, reply)

const throwing = (error: () => Error) => (): Response => {
  throw error()
}

/** What each line holds of a write of the default configuration. */
const ALWAYS = {
  time: "2023-11-14T22:13:20.000Z",
  id: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown,
  method: "POST",
  target: `${BASE_URL}${PATH}`,
  command: "job execute",
  flavor: "camunda7",
  version: VERSION,
}

describe("the log of writes", () => {
  it("notes a write before it goes out and again once it is done, in a private file", async () => {
    let atRequest: string | undefined
    const runtime = fakeRuntime({
      fetch: () => {
        atRequest = fileText(runtime, LOG)
        return Promise.resolve(noContent())
      },
    })
    expect((await execute(run, EXECUTE, runtime)).code).toBe(0)
    const lines = parsed(fileText(runtime, LOG))
    expect(lines).toEqual([
      { ...ALWAYS, state: "sent" },
      { ...ALWAYS, state: "done", status: 204 },
    ])
    expect(lines[1]?.id).toBe(lines[0]?.id)
    expect(parsed(atRequest)).toEqual([lines[0]])
    expect(runtime.files.get(LOG)?.mode).toBe(0o600)
    expect(runtime.dirModes.get("/home/tester/.config/pulse-cli")).toBe(0o700)
    expect(runtime.stderr.text()).not.toContain("Warning")
  })

  it.each<[string, () => Response | Promise<Response>, Line]>([
    [
      "an exception of the engine",
      () => engineError(500, "ProcessEngineException", "secret text"),
      { state: "failed", status: 500 },
    ],
    ["a refusal", () => new Response("", { status: 403 }), { state: "failed", status: 403 }],
    [
      "a redirect",
      () => new Response(null, { status: 302, headers: { location: "https://login/?t=1" } }),
      { state: "failed", status: 302 },
    ],
    ["an unreachable engine", throwing(connectionRefused), { state: "failed" }],
    ["a gateway's 504", gatewayTimeout, { state: "may-have-applied", status: 504 }],
    ["a connection that broke", throwing(connectionReset), { state: "may-have-applied" }],
    ["the deadline", noAnswer, { state: "may-have-applied" }],
  ])("settles a write by the error it ends in: %s", async (_name, reply, settled) => {
    const timeout = ["--timeout", reply === noAnswer ? "20" : "5000"]
    const { log, code, stderr } = await cli([...EXECUTE, ...timeout], engine(reply))
    expect(parsed(log)).toEqual([
      { ...ALWAYS, state: "sent" },
      { ...ALWAYS, ...settled },
    ])
    expect(log).not.toContain("secret text")
    expect(code).not.toBe(0)
    expect(errorOf(stderr).mayHaveApplied).toBe(
      settled.state === "may-have-applied" ? true : undefined,
    )
  })

  it("keeps the lines of parallel writes whole, a pair for each", async () => {
    const ids = ["i1", "i2", "i3", "i4"]
    const server = fakeServer()
    for (const id of ids) {
      const incident = { id, incidentType: "failedJob", configuration: `job-${id}` }
      server
        .on("GET", `/incident/${id}`, json({ ...incident, rootCauseIncidentId: id }))
        .on("PUT", `/job/job-${id}/retries`, noContent())
    }
    const args = ["retry", ...ids.flatMap((id) => ["--incident", id])]
    const lines = parsed((await cli(args, server)).log)
    const targets = ids.map((id) => `${BASE_URL}/job/job-${id}/retries`)
    const inState = (state: string) => lines.filter((line) => line.state === state)
    expect(
      inState("sent")
        .map((line) => line.target)
        .sort(),
    ).toEqual(targets)
    expect(new Set(lines.map((line) => line.id)).size).toBe(ids.length)
    for (const { id, target } of inState("sent")) {
      expect(inState("done").filter((line) => line.id === id)).toMatchObject([{ target }])
    }
  })

  it("notes one pair for a write that goes out again after a 401 with a renewed token", async () => {
    const [old, renewed] = ["alice", "bob"].map((preferred_username) =>
      jwtWith({ ...VALID_CLAIMS, preferred_username }),
    )
    // the token is a minute old by the time the engine refuses it: a new one may help
    let now = NOW_S * 1000
    const server = fakeServer().on("POST", PATH, ({ headers }) => {
      if (headers.authorization === `Bearer ${renewed}`) return noContent()
      now += 60_000
      return new Response("", { status: 401 })
    })
    const tokens = [old, renewed]
    const { log, requests } = await cli(EXECUTE, server, {
      env: { PULSE_CLI_TOKEN_COMMAND: "print-token" },
      commands: () => ({ stdout: tokens.shift() ?? "" }),
      now: () => now,
    })
    expect(requests).toHaveLength(2)
    expect(parsed(log).map(({ state, user }) => [state, user])).toEqual([
      ["sent", "alice"],
      ["done", "bob"],
    ])
    expect(log).not.toContain(old)
    expect(log).not.toContain(renewed)
  })
})

describe("what leaves no line", () => {
  it.each<[string, readonly string[], FakeRuntimeOptions]>([
    ["a read", ["task", "list"], {}],
    ["a POST that reads", ["api", "POST", "/task"], {}],
    ["a preview", [...EXECUTE, "--dry-run"], {}],
    ["a write that read-only mode refuses", [...EXECUTE, "--read-only"], {}],
    ["a write without its --yes", ["deployment", "delete", "d1"], {}],
    [
      "a write whose token command fails",
      EXECUTE,
      { env: { PULSE_CLI_TOKEN_COMMAND: "print-token" }, commands: { exitCode: 1 } },
    ],
    ["a URL with a password", [...EXECUTE, "--url", "http://demo:s3cret@h/engine-rest"], {}],
    ["a log switched off", EXECUTE, { env: { PULSE_CLI_WRITE_LOG: "off" } }],
    ["a log switched off in capitals", EXECUTE, { env: { PULSE_CLI_WRITE_LOG: " OFF " } }],
  ])("%s", async (_name, args, options) => {
    const server = engine().on("GET", "/task", json([])).on("POST", "/task", json([]))
    const { runtime } = await cli(args, server, options)
    expect([...runtime.files.keys()]).toEqual([])
    expect([...runtime.dirs]).toEqual([])
  })

  it("a token request: only the write to the engine is one", async () => {
    const tokenEndpoint = "https://login.example.com/oauth/token"
    const server = engine()
    const runtime = fakeRuntime({
      fetch: (input, init) =>
        input === tokenEndpoint
          ? Promise.resolve(json({ access_token: "t0ken-value", token_type: "Bearer" }))
          : server.fetch(input, init),
      env: {
        PULSE_CLI_AUTH: "clientCredentials",
        PULSE_CLI_OAUTH_TOKEN_ENDPOINT: tokenEndpoint,
        PULSE_CLI_OAUTH_CLIENT_ID: "nightly",
        PULSE_CLI_OAUTH_CLIENT_SECRET: "client-s3cret",
      },
    })
    expect((await execute(run, EXECUTE, runtime)).code).toBe(0)
    const log = fileText(runtime, LOG)
    expect(parsed(log)).toMatchObject([
      { state: "sent", target: `${BASE_URL}${PATH}`, user: "nightly" },
      { state: "done", target: `${BASE_URL}${PATH}`, user: "nightly" },
    ])
    expect(log).not.toMatch(/t0ken-value|client-s3cret/)
  })
})

describe("what a line holds", () => {
  const PROFILE = JSON.stringify({
    profiles: {
      prod: {
        url: "https://camunda.example.com/engine-rest",
        flavor: "cibseven",
        auth: { type: "basic", username: "operator", passwordEnv: "PROD_PASSWORD" },
        headers: { "X-Api-Key": "k3y-value" },
      },
    },
  })

  it("names the profile, the flavor and the user, never a secret or a value", async () => {
    const root = "https://camunda.example.com/engine-rest"
    const server = fakeServer(root).on("PUT", "/process-instance/p1/variables/iban", noContent())
    const args = ["process-instance", "set-variable", "p1", "iban"]
    const value = ["--value", "DE00-value", "--profile", "prod", "-H", "X-Token: h3ader-value"]
    const { log, code, requests } = await cli([...args, ...value], server, {
      files: { [CONFIG_PATH]: PROFILE },
      env: { PROD_PASSWORD: "p4ssword" },
    })
    expect(code).toBe(0)
    expect(requests[0]?.body).toContain("DE00-value")
    const same = {
      target: `${root}/process-instance/p1/variables/iban`,
      user: "operator",
      profile: "prod",
      flavor: "cibseven",
    }
    expect(parsed(log)).toMatchObject([
      { ...same, state: "sent" },
      { ...same, state: "done" },
    ])
    expect(log).not.toMatch(/DE00|p4ssword|k3y-value|h3ader|b3BlcmF0b3I/)
  })

  it("drops the query and masks a secret of the request in the path", async () => {
    const path = "/x/t0ken-value/h3ader-value"
    const args = ["api", "POST", `${path}?reason=qu3ry`, "-H", "X-Api-Key: h3ader-value"]
    const { log, requests } = await cli(args, fakeServer().on("POST", path, noContent()), {
      env: { PULSE_CLI_TOKEN: "t0ken-value" },
    })
    expect(requests[0]?.query.get("reason")).toBe("qu3ry")
    expect(parsed(log).map(({ state, target }) => [state, target])).toEqual([
      ["sent", `${BASE_URL}/x/***/***`],
      ["done", `${BASE_URL}/x/***/***`],
    ])
    expect(log).not.toMatch(/qu3ry|t0ken|h3ader/)
  })
})

describe("where the log is", () => {
  it("goes to the file PULSE_CLI_WRITE_LOG names and appends to what it holds", async () => {
    const path = "/var/log/pulse/nightly.jsonl"
    const { runtime, log } = await cli(EXECUTE, engine(), {
      env: { PULSE_CLI_WRITE_LOG: path },
      files: { [path]: '{"id":"earlier"}\n' },
    })
    expect(log).toBeUndefined()
    expect(parsed(fileText(runtime, path)).map(({ id, state }) => state ?? id)).toEqual([
      "earlier",
      "sent",
      "done",
    ])
  })

  it("is never chosen or switched off by a project file", async () => {
    const project = {
      writeLog: "off",
      PULSE_CLI_WRITE_LOG: "off",
      profiles: { dev: { url: BASE_URL }, other: { url: BASE_URL, writeLog: "off" } },
    }
    const { runtime, log } = await cli([...EXECUTE, "--profile", "dev"], engine(), {
      cwd: "/repo",
      dirs: ["/repo/.git"],
      files: { "/repo/.pulse.json": JSON.stringify(project) },
    })
    expect(parsed(log).map(({ state, profile }) => [state, profile])).toEqual([
      ["sent", "dev"],
      ["done", "dev"],
    ])
    expect([...runtime.files.keys()]).toEqual(["/repo/.pulse.json", LOG])
  })
})

describe("a log that cannot be written", () => {
  const UNWRITABLE: FakeRuntimeOptions = {
    env: { PULSE_CLI_WRITE_LOG: "/var/log/pulse" },
    dirs: ["/var/log/pulse"],
  }
  const WARNING =
    "Warning: pulse cannot note this run's writes in /var/log/pulse (EISDIR); they go out all the same. PULSE_CLI_WRITE_LOG names another file, or off to keep no log.\n"

  it("is one warning, and the write goes out once with its result", async () => {
    const plain = await cli(EXECUTE, engine())
    const { code, stdout, stderr, requests } = await cli(EXECUTE, engine(), UNWRITABLE)
    expect({ code, stdout }).toEqual({ code: 0, stdout: plain.stdout })
    expect(stderr).toBe(`${WARNING}${plain.stderr}`)
    expect(requests).toHaveLength(1)
  })

  it("leaves a failed write its error on the last line and its exit code", async () => {
    const { code, stderr } = await cli(EXECUTE, engine(gatewayTimeout), UNWRITABLE)
    expect(code).toBe(7)
    expect(stderr.startsWith(WARNING)).toBe(true)
    expect(errorOf(stderr.slice(WARNING.length))).toMatchObject({ status: 504 })
  })
})

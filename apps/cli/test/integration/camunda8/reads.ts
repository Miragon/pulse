/**
 * The CLI's reads of the live cluster, once per sign-in of the leg: `pulse ping` (its version from
 * the topology, the url as the profile names it, which holds no password to mask since the CLI
 * refuses a url with one, the latency, the sign-in) and `pulse status` as JSON, of the whole cluster
 * and of the processes the recording names, each held to what it prints over c8-core's recording of
 * the same world (status-form.ts). Then a command of the Camunda 7 REST API alone, refused with
 * DIALECT_NOT_SERVED before anything reaches the cluster: the tripwire in front of it sees no
 * request, and the run's trace names none, a token request neither, while `pulse ping` through the
 * same tripwire is seen.
 */

import { describe, expect, it } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { expectError, expectSuccess } from "../support/expect.js"
import { SENT_REQUEST } from "../support/trace.js"
import { formOf, runProblems } from "./status-form.js"
import type { ClusterSuite, CliLogin } from "./suite.js"

/** The command of the Camunda 7 REST API alone that a cluster refuses: GET /incident. */
const CAMUNDA_7_ONLY = ["incident", "list"]

/** `pulse status` of the whole cluster, then of the recording's keys, and what each prints there. */
const STATUS_RUNS = [
  ["the whole cluster", [], C8_STATUS_ENGINE.expected.cliStatus],
  [
    `the processes ${C8_STATUS_ENGINE.byKey.join(" and ")}`,
    ["--process-definition-key", C8_STATUS_ENGINE.byKey.join(",")],
    C8_STATUS_ENGINE.expected.cliStatusByKey,
  ],
] as const

function loginOf(suite: ClusterSuite, profile: string): CliLogin {
  const login = suite.logins.find((candidate) => candidate.profile === profile)
  if (login === undefined) throw new Error(`the leg signs in by no profile ${profile}`)
  return login
}

function registerLogin(suite: () => ClusterSuite, profile: string): void {
  const selected = ["--profile", profile]

  it("pulse ping reads the cluster's version from its topology, the url, the latency, the sign-in", async () => {
    const { cli, cluster, leg } = suite()
    const login = loginOf(suite(), profile)
    const ping = expectSuccess(await cli(["ping", ...selected])).json<{ latencyMs: number }>()
    expect(ping).toEqual({
      url: cluster.url,
      reachable: true,
      version: leg.version,
      latencyMs: expect.any(Number),
      auth: login.auth,
      ...login.user,
    })
    expect(Number.isInteger(ping.latencyMs) && ping.latencyMs >= 0).toBe(true)
  })

  it.each(STATUS_RUNS)(
    "pulse status of %s prints what it prints over the recording, but what a run gives anew",
    async (_name, args, recorded) => {
      const { cli, cluster, leg, since } = suite()
      const status = expectSuccess(await cli(["status", ...args, ...selected])).json()
      const run = { url: cluster.url, version: leg.version, since, until: Date.now() }
      expect(runProblems(status, run)).toEqual([])
      expect(formOf(status)).toEqual(formOf(recorded))
    },
  )
}

/** Registers the reads of each of `profiles`, the leg's sign-ins, then the refusal. */
export function registerClusterReads(suite: () => ClusterSuite, profiles: readonly string[]): void {
  for (const profile of profiles) {
    describe(`signed in by profile ${profile}`, () => {
      registerLogin(suite, profile)
    })
  }

  it("refuses a command of the Camunda 7 REST API with DIALECT_NOT_SERVED, nothing sent", async () => {
    const { cli, tripwire } = suite()
    const at = ["--profile", "tripwire"]
    const refused = await cli([...CAMUNDA_7_ONLY, ...at, "--verbose"])
    expect(expectError(refused, "DIALECT_NOT_SERVED", 3).message).toBe(
      "pulse incident list runs on engines of the Camunda 7 REST API (Camunda 7, CIB seven, " +
        "Operaton), and the engine of this run speaks Camunda 8's Orchestration Cluster REST " +
        "API: nothing was sent.",
    )
    expect(refused.stdout).toBe("")
    expect(refused.stderr).not.toMatch(SENT_REQUEST)
    expect(tripwire.sent).toEqual([])
    expectSuccess(await cli(["ping", ...at]))
    expect(tripwire.sent).toEqual(["GET /v2/topology"])
  })
}

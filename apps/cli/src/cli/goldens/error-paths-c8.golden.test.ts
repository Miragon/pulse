/**
 * Error-path goldens of the CLI on a Camunda 8 cluster: the stderr line, the exit code and stdout
 * of `pulse ping` on a cluster (flavor camunda8) for each way a read of it can fail, and of
 * `pulse status` where its reads meet a case (a version by its key, keys beyond 2^53, searches,
 * statistics), of `pulse inspect` for an instance the cluster lacks, byte for byte, with the
 * requests the cluster saw, through `run` and the real `fetch` against loopback clusters. A case of client credentials runs its probes as runs of one
 * machine, which share the token directory, at the seconds they name (`atSecond`). The case names
 * and the cluster answers are test/support/error-cases-c8.ts's, a copy of the C8 adapter's, and,
 * for a status of an open incident, test/support/status-cases-c8.ts's;
 * test/__golden__/error-paths-c8/README.md says per case what is pinned, what is not and why.
 * Intended change: `pnpm --fail-if-no-match --filter @miragon/pulse-cli golden:update` (refused
 * in CI).
 */

import { CLOSED_PORT } from "@miragon/pulse-http/testing/loopback"
import { afterEach, beforeEach, describe, it, vi } from "vitest"
import type { EngineAnswer } from "../../../test/support/c8-loopback.js"
import { clusterWorld } from "../../../test/support/c8-cluster-world.js"
import {
  acceptingOnly,
  belowTheFloor,
  CAMUNDA_8_CASES,
  echoesSecrets,
  ERROR_PATH_CASES,
  issuing,
  operateInsteadOfV2,
  outsideV2,
  rateLimitedOnce,
  redirectToLogin,
  refusingEveryToken,
  refusingTheClient,
  TOKEN_PATH,
  unauthorizedBasic,
  unauthorizedWithoutLogin,
  withoutSecondaryStorage,
} from "../../../test/support/error-cases-c8.js"
import { execute, type FakeRuntime, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { assertGolden, expectReadmeMatches, linesOf } from "../../../test/support/golden.js"
import {
  type LoopbackEngine,
  sentLines,
  startEngine,
  startSilentEngine,
  startTlsEngine,
  UNRESOLVABLE_ORIGIN,
  withoutPorts,
} from "../../../test/support/loopback-engine.js"
import {
  incidentOfAVersionGone,
  incidentWorld,
  pastTheCapForStatus,
  UNKNOWN_INSTANCE,
} from "../../../test/support/status-cases-c8.js"
import { run } from "../run.js"

type Cluster = Omit<LoopbackEngine, "origin"> & {
  /** The cluster's REST root as configured (PULSE_CLI_URL). */
  readonly url: string
}

interface Probe {
  readonly argv: readonly string[]
  /** The reads the command starts before any answer: the cluster answers none before they came. */
  readonly round: number
  /** The reads it starts once each round before is answered, before any further answer. */
  readonly later?: readonly number[]
  /** The second of a case of client credentials the run starts at. */
  readonly atSecond?: number
  /** The clock stands still during the run: c8-core times a status's version by it (0 ms). */
  readonly frozenClock?: true
}

type Case = (typeof ERROR_PATH_CASES)[number] | (typeof CAMUNDA_8_CASES)[number]

interface PinnedCase {
  readonly name: Case
  readonly cluster: () => Promise<Cluster>
  readonly env?: Readonly<Record<string, string>>
  /** The command lines to run; default: `pulse ping`, the topology read. */
  readonly probes?: readonly Probe[]
  /** The run signs in with client credentials at the cluster's token endpoint (TOKEN_PATH). */
  readonly client?: true
}

/** `pulse ping`: the cluster's topology, a single GET. */
const PING: Probe = { argv: ["ping"], round: 1 }

/**
 * `pulse status`: the topology, then the three reads that wait for it (the processes, their
 * statistics and the newest open incidents), all three held until they came, so the first answer
 * that fails the run is the same in every run.
 */
const STATUS: Probe = { argv: ["status"], round: 1, later: [3], frozenClock: true }

/** `pulse inspect` of an instance the cluster answers with its 404: the topology, then its read. */
const INSPECT_UNKNOWN: Probe = { argv: ["inspect", UNKNOWN_INSTANCE], round: 1, later: [1] }

/** The same command line for a person: the error as text instead of JSON. */
const asTable = (probe: Probe): Probe => ({ ...probe, argv: [...probe.argv, "-o", "table"] })

const at = (suffix: string, answer: EngineAnswer) => async (): Promise<Cluster> => {
  const engine = await startEngine(answer)
  return { ...engine, url: `${engine.origin}${suffix}` }
}

const restRoot = (answer: EngineAnswer) => at("/v2", answer)

const nothingListens = (url: string): Cluster => ({
  url,
  requests: [],
  begin: () => undefined,
  shortRound: () => undefined,
  close: () => Promise.resolve(),
})

const BASIC = { PULSE_CLI_AUTH: "basic", PULSE_CLI_USERNAME: "demo" }
const BEARER = { PULSE_CLI_AUTH: "bearer" }

/** `pulse ping` at a second of a case of client credentials; held, it sends nothing. */
const pingAt = (atSecond: number, round = 1): Probe => ({ argv: ["ping"], round, atSecond })

/** The variables of client credentials at the token endpoint of the cluster at `url`. */
const clientEnv = (url: string) => ({
  PULSE_CLI_AUTH: "clientCredentials",
  PULSE_CLI_OAUTH_TOKEN_ENDPOINT: `${new URL(url).origin}${TOKEN_PATH}`,
  PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader",
  PULSE_CLI_OAUTH_CLIENT_SECRET: "reader-secret",
})

const PINNED: readonly PinnedCase[] = [
  { name: "redirect", cluster: restRoot(redirectToLogin) },
  {
    name: "unauthorized-none",
    cluster: restRoot(unauthorizedWithoutLogin),
    probes: [PING, asTable(PING)],
  },
  {
    name: "unauthorized-basic",
    cluster: restRoot(unauthorizedBasic),
    env: { ...BASIC, PULSE_CLI_PASSWORD: "demo-secret" },
  },
  {
    name: "unauthorized-bearer",
    cluster: restRoot(refusingEveryToken),
    env: { ...BEARER, PULSE_CLI_TOKEN: "tok-demo-123" },
  },
  { name: "wrong-rest-root", cluster: at("", outsideV2), probes: [PING, asTable(PING)] },
  {
    name: "missing-resource",
    cluster: restRoot(incidentOfAVersionGone),
    probes: [STATUS, INSPECT_UNKNOWN],
  },
  {
    name: "engine-text-echoes-secret-basic",
    cluster: restRoot(echoesSecrets),
    env: { ...BASIC, PULSE_CLI_PASSWORD: "demo-secret" },
  },
  {
    name: "engine-text-echoes-secret-bearer",
    cluster: restRoot(echoesSecrets),
    env: { ...BEARER, PULSE_CLI_TOKEN: "tok-demo-123" },
  },
  {
    name: "deadline-exceeded",
    cluster: async () => {
      const engine = await startSilentEngine()
      return { ...engine, url: `${engine.origin}/v2` }
    },
    env: { PULSE_CLI_TIMEOUT: "300" },
  },
  {
    name: "unreachable",
    cluster: () => Promise.resolve(nothingListens(`http://127.0.0.1:${String(CLOSED_PORT)}/v2`)),
    probes: [PING, asTable(PING)],
  },
  {
    name: "tls-failure",
    cluster: async () => {
      const engine = await startTlsEngine(clusterWorld)
      return { ...engine, url: `${engine.origin}/v2` }
    },
  },
  {
    name: "dns-failure",
    cluster: () => Promise.resolve(nothingListens(`${UNRESOLVABLE_ORIGIN}/v2`)),
  },
  {
    name: "basic-password-euro",
    cluster: restRoot(clusterWorld),
    env: { ...BASIC, PULSE_CLI_PASSWORD: "pässw€rd" },
  },
  {
    name: "path-value-dot",
    cluster: restRoot(clusterWorld),
    probes: [".", ".."].map((key) => ({ argv: ["process-instance", "get", key], round: 0 })),
  },
  { name: "double-slash-root", cluster: at("/v2//", clusterWorld) },
  {
    name: "token-line-break-inside",
    cluster: restRoot(clusterWorld),
    env: { ...BEARER, PULSE_CLI_TOKEN: "tok-demo-123\nsecond-line" },
  },
  {
    name: "token-line-break-trailing",
    cluster: restRoot(clusterWorld),
    env: { ...BEARER, PULSE_CLI_TOKEN: "tok-demo-123\n" },
  },
  { name: "integer-beyond-2-53", cluster: restRoot(incidentWorld), probes: [STATUS] },
  {
    name: "token-endpoint-refusal",
    cluster: restRoot(refusingTheClient),
    client: true,
    probes: [pingAt(0), pingAt(59, 0), pingAt(61)],
  },
  {
    name: "token-endpoint-rate-limit",
    cluster: restRoot(rateLimitedOnce()),
    client: true,
    probes: [pingAt(0), pingAt(29, 0), pingAt(31)],
  },
  {
    name: "unauthorized-renewed",
    cluster: restRoot(issuing(["tok-old-1", "tok-new-2"], acceptingOnly("tok-new-2"))),
    client: true,
    probes: [pingAt(0), pingAt(31)],
  },
  {
    name: "unauthorized-after-the-one-retry",
    cluster: restRoot(issuing(["tok-one-1", "tok-two-2", "tok-three-3"], refusingEveryToken)),
    client: true,
    probes: [pingAt(0), pingAt(31)],
  },
  { name: "version-below-the-floor", cluster: restRoot(belowTheFloor) },
  { name: "url-of-operate", cluster: at("/operate", operateInsteadOfV2) },
  {
    name: "no-secondary-storage",
    cluster: restRoot(withoutSecondaryStorage),
    probes: [PING, STATUS],
  },
  {
    name: "statistics-past-10000-rows",
    cluster: () => restRoot(pastTheCapForStatus())(),
    // The processes the whole cluster's status read past the cap, a lower bound; a named one's alone.
    probes: [
      STATUS,
      { ...STATUS, argv: ["status", "--process-definition-key", "pulse-process-7"] },
    ],
  },
]

/** The files a run left, for the next run of the same machine. */
const filesOf = (runtime: FakeRuntime) =>
  Object.fromEntries([...runtime.files].map(([path, file]) => [path, file.data]))

const START = 1_700_000_000_000

/**
 * Runs one command line behind the cluster's barrier, on the files of `before` and at its second
 * when it names one; a round it never filled fails the case.
 */
async function probed(
  cluster: Cluster,
  probe: Probe,
  env: Readonly<Record<string, string>>,
  before?: FakeRuntime,
) {
  const later = probe.later ?? []
  cluster.begin(probe.round, ...later)
  const second = probe.atSecond
  const at = second === undefined ? {} : { now: () => START + second * 1000 }
  const files = before === undefined ? {} : { files: filesOf(before) }
  const runtime = fakeRuntime({ env, fetch: globalThis.fetch, ...at, ...files })
  if (probe.frozenClock === true) vi.useFakeTimers({ toFake: ["Date"], now: START })
  const outcome = await execute(run, probe.argv, runtime).finally(() => {
    vi.useRealTimers()
  })
  const short = cluster.shortRound()
  if (short !== undefined) {
    const rounds = [probe.round, ...later].join(", then ")
    throw new Error(
      `pulse ${probe.argv.join(" ")} started ${String(short)} reads of a round before the cluster ` +
        `answered, not as its rounds (${rounds}) say: set them to the reads it starts in parallel.`,
    )
  }
  return { outcome, runtime }
}

/** Runs each probe on a fresh runtime with the case's environment against its cluster. */
async function goldenOf({ name, cluster: start, env = {}, probes = [PING], client }: PinnedCase) {
  const cluster = await start()
  const signIn = client === true ? clientEnv(cluster.url) : {}
  const config = { PULSE_CLI_FLAVOR: "camunda8", PULSE_CLI_URL: cluster.url, ...env, ...signIn }
  try {
    const results = []
    let before: FakeRuntime | undefined
    for (const probe of probes) {
      const { outcome, runtime } = await probed(cluster, probe, config, before)
      before = client === true ? runtime : undefined
      results.push({
        argv: probe.argv,
        ...(probe.atSecond === undefined ? {} : { atSecond: probe.atSecond }),
        exitCode: outcome.code,
        stdoutLines: linesOf(outcome.stdout),
        stderrLines: linesOf(outcome.stderr),
        sent: sentLines(cluster.requests),
      })
    }
    return { case: name, config, probes: results }
  } finally {
    await cluster.close()
  }
}

beforeEach(() => {
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("what the CLI reports when a read of a cluster fails", () => {
  it.each(PINNED.map((pinned) => [pinned.name, pinned] as const))("%s", async (name, pinned) => {
    assertGolden("error-paths-c8", name, withoutPorts(await goldenOf(pinned)))
  })

  it("the README names every case in its two tables, and exactly the pinned ones have a golden", () => {
    expectReadmeMatches(
      "error-paths-c8",
      PINNED.map((pinned) => pinned.name),
      [...ERROR_PATH_CASES, ...CAMUNDA_8_CASES],
    )
  })
})

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { bootServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import {
  type AdapterCall,
  board,
  BOARD,
  BOARD_FILE,
  bootOver,
  CLOCK_START,
  type Engine,
  ENGINE,
  goldenOf,
  type PinnedCase,
  type Probe,
  type SignIn,
} from "./c8-error-goldens.js"
import { clusterWorld, INSTANCE_KEY } from "./c8-cluster-world.js"
import { LISTED_VARIABLES, MISSING_VARIABLES, namingVariables } from "./c8-variable-probes.js"
import {
  acceptingOnly,
  belowTheFloor,
  CAMUNDA_8_CASES,
  echoesSecrets,
  ERROR_PATH_CASES,
  issuing,
  missingInstance,
  operateInsteadOfV2,
  outsideV2,
  rateLimitedOnce,
  redirectToLogin,
  refusingEveryToken,
  refusingTheClient,
  statisticsPastTheCap,
  TOKEN_PATH,
  unauthorizedBasic,
  unauthorizedWithoutLogin,
  withoutSecondaryStorage,
} from "./error-cases-c8.js"
import {
  c8SentLines,
  type EngineAnswer,
  startC8Engine,
  startSilentC8Engine,
  startTlsC8Engine,
} from "./fake-c8-cluster.js"
import { CLOSED_PORT, UNRESOLVABLE_ORIGIN, withoutPorts } from "./fake-engines.js"
import { ERROR_PATH_C8_DIR, expectReadmeMatches, modelResult, OUTPUT_DIR } from "./goldens.js"
import {
  incidentOfAVersionGone,
  missingIncident,
  RESOLVED_INCIDENT_KEY,
  resolvedIncident,
  TOOL_CASES,
  UNKNOWN_INCIDENT_KEY,
  VERSION_GONE_INCIDENT_KEY,
} from "./tool-cases-c8.js"
import { WRITE_CASES } from "./write-cases-c8.js"

/**
 * Error-path goldens of Camunda 8 (T0): what the server reports when a Camunda 8 cluster's call
 * fails, through the real app (`createApp`) against a loopback cluster whose token endpoint sits
 * at Keycloak's path on the same origin, under a clock the test holds (`Date`, which the token
 * source and the board's floor read). Each case opens a board over that one engine
 * (`engine_open_cockpit` view `board`) unless it names its own probes: the facts the model reads
 * (its engine's state and failure code), the board the view renders (the failure's message with
 * its hint) and the requests the cluster and its token endpoint saw. The case names and the
 * answers are error-cases-c8.ts's, a copy of the C8 adapter's; each probe names the adapter's
 * call whose failure it must equal (`matches`), which scripts/error-path-goldens.test.mjs holds
 * case by case. The cases a tool of the server's own makes stand apart (tool-cases-c8.ts), with
 * no call of the adapter's to match; the write cases a cluster refuses run in
 * error-paths-c8.writes.golden.test.ts (write-cases-c8.ts), and the README check here names them.
 * `__golden__/error-paths-c8/README.md` says per case what is pinned and why.
 * Intended change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const BOARD_PROBE = board()
const DETAIL: AdapterCall = `getInstanceDetail ${INSTANCE_KEY}`

/** The cluster's processes, as the model reads them: its engine screen as JSON. */
const ENGINE_SCREEN: Probe = {
  tool: "engine_get_screen",
  arguments: { engine: ENGINE, screen: "engine" },
  matches: "listDefinitions",
}

/** The world's instance by its key, as the model reads it: its instance screen as JSON. */
const INSTANCE_PROBE: Probe = {
  tool: "engine_get_screen",
  arguments: { engine: ENGINE, screen: "instance", processInstanceId: INSTANCE_KEY },
  matches: DETAIL,
}

/**
 * The world's instance inspected (#841 M1): by its key, read as the adapter's `getInstanceDetail`
 * reads it; by an id the cluster gives no instance, refused before anything is sent; by a business
 * key two orders carry, both named, and the instance one of them called, which carries it too, not.
 */
const inspectProbe = (selection: Readonly<Record<string, unknown>>, matches?: AdapterCall) => ({
  tool: "engine_inspect_process_instance",
  arguments: { engine: ENGINE, ...selection },
  ...(matches === undefined ? {} : { matches }),
})
const INSPECT_PROBES: readonly Probe[] = [
  inspectProbe({ processInstanceId: INSTANCE_KEY }, DETAIL),
  inspectProbe({ processInstanceId: "f81d4fae-7dec-11d0-a765-00a0c91e6bf6" }),
  inspectProbe({ businessKey: "ORD-1001" }),
]

/** The diagram's XML feed, the one read of a key the server takes: no key, no request. */
const xmlOf = (id: string, matches: AdapterCall = `getInstanceDetail ${id}`): Probe => ({
  tool: "engine_bpmn_xml_data",
  arguments: { engine: ENGINE, processDefinitionId: id },
  matches,
})

/**
 * The XML of the world's process version, whose first read is the cluster's version as
 * describeEngine's: its tool error states the failure and the hint, as the board's engine does.
 */
const XML_PROBE = xmlOf("2251799813685326", "describeEngine")

const restRoot =
  (answer: () => EngineAnswer, suffix = "/v2") =>
  async (): Promise<Engine> => {
    const engine = await startC8Engine(answer())
    return { ...engine, url: `${engine.origin}${suffix}` }
  }

const always = (answer: EngineAnswer) => () => answer

const nothingListens = (origin: string): Engine => ({
  origin,
  url: `${origin}/v2`,
  requests: [],
  close: () => Promise.resolve(),
})

const basic = (password: string) => (): SignIn => ({
  auth: { type: "basic", username: "demo", passwordEnv: "ENGINE_SECRET_C8_PASSWORD" },
  secrets: { ENGINE_SECRET_C8_PASSWORD: password },
})

const clientCredentials = (origin: string): SignIn => ({
  auth: {
    type: "clientCredentials",
    tokenEndpoint: `${origin}${TOKEN_PATH}`,
    clientId: "pulse-reader",
    clientSecretEnv: "ENGINE_SECRET_C8_CLIENT",
    audience: "camunda",
  },
  secrets: { ENGINE_SECRET_C8_CLIENT: "reader-secret" },
})

/**
 * The world, and its one instance in every instance search: the board reads instances by search,
 * never by key, so the instance beyond 2^53 reaches it here. It calls no instance, so a search of
 * the instances it called finds none (an inspection's, #841 M1).
 */
const listingTheInstance: EngineAnswer = (request) => {
  if (request.target !== "/v2/process-instances/search") return clusterWorld(request)
  const { filter } = JSON.parse(request.body ?? "{}") as { filter?: Record<string, unknown> }
  if (filter?.parentProcessInstanceKey !== undefined) return clusterWorld(request)
  const instance = clusterWorld({ method: "GET", target: `/v2/process-instances/${INSTANCE_KEY}` })
  const page = { totalItems: 1, hasMoreTotalItems: false, startCursor: null, endCursor: null }
  return { body: { items: [instance.body], page } }
}

/**
 * The world without its instance (`missingInstance`), whose instance searches list three others
 * with the business key ORD-1001: two orders and the instance the first called, which a cluster
 * hands its caller's business id, so a selection names the two orders alone (#841 M1).
 */
const missingWithTwoOrders: EngineAnswer = (request) => {
  if (request.target !== "/v2/process-instances/search") return missingInstance(request)
  const { body } = clusterWorld({ method: "GET", target: `/v2/process-instances/${INSTANCE_KEY}` })
  const order = { ...(body as object), processInstanceKey: "9007199254740995" }
  const called = {
    ...order,
    processInstanceKey: "9007199254740997",
    parentProcessInstanceKey: "9007199254740995",
  }
  const other = { ...order, processInstanceKey: "9007199254740999" }
  const page = { totalItems: 3, hasMoreTotalItems: false, startCursor: null, endCursor: null }
  return { body: { items: [order, called, other], page } }
}

const MORE_THAN_THE_CAP = String(64 * 1024 * 1024 + 1)

const SHARED: readonly PinnedCase[] = [
  { name: "redirect", engine: restRoot(always(redirectToLogin)) },
  { name: "unauthorized-none", engine: restRoot(always(unauthorizedWithoutLogin)) },
  {
    name: "unauthorized-basic",
    engine: restRoot(always(unauthorizedBasic)),
    signIn: basic("demo-secret"),
  },
  {
    name: "unauthorized-bearer",
    engine: restRoot(() => issuing(["tok-demo-123"], refusingEveryToken)),
    signIn: clientCredentials,
  },
  {
    name: "wrong-rest-root",
    engine: restRoot(always(outsideV2), ""),
    probes: [BOARD_PROBE, XML_PROBE],
  },
  {
    name: "missing-resource",
    engine: restRoot(always(missingWithTwoOrders)),
    probes: [INSTANCE_PROBE, ...INSPECT_PROBES, ...MISSING_VARIABLES],
  },
  {
    name: "engine-text-echoes-secret-basic",
    engine: restRoot(always(echoesSecrets)),
    signIn: basic("demo-secret"),
  },
  {
    name: "engine-text-echoes-secret-bearer",
    engine: restRoot(always(echoesSecrets)),
    signIn: clientCredentials,
  },
  {
    name: "deadline-exceeded",
    engine: async () => {
      const engine = await startSilentC8Engine()
      return { ...engine, url: `${engine.origin}/v2` }
    },
    timeout: 300,
  },
  {
    name: "unreachable",
    engine: () => Promise.resolve(nothingListens(`http://127.0.0.1:${String(CLOSED_PORT)}`)),
  },
  {
    name: "tls-failure",
    engine: async () => {
      const engine = await startTlsC8Engine(clusterWorld)
      return { ...engine, url: `${engine.origin}/v2` }
    },
  },
  { name: "dns-failure", engine: () => Promise.resolve(nothingListens(UNRESOLVABLE_ORIGIN)) },
  {
    name: "too-large-response",
    engine: restRoot(
      always(() => ({
        raw: "{",
        contentType: "application/json",
        headers: { "Content-Length": MORE_THAN_THE_CAP },
        hold: true,
      })),
    ),
  },
  {
    name: "basic-password-euro",
    engine: restRoot(always(clusterWorld)),
    signIn: basic("pässw€rd"),
  },
  {
    name: "path-value-dot",
    engine: restRoot(always(clusterWorld)),
    probes: [xmlOf("."), xmlOf("..")],
  },
  { name: "double-slash-root", engine: restRoot(always(clusterWorld), "/v2//") },
  {
    name: "token-line-break-inside",
    engine: restRoot(() => issuing(["tok-demo\n123"])),
    signIn: clientCredentials,
  },
  {
    name: "token-line-break-trailing",
    engine: restRoot(() => issuing(["tok-demo-123\n"])),
    signIn: clientCredentials,
  },
  {
    name: "integer-beyond-2-53",
    engine: restRoot(always(namingVariables(listingTheInstance))),
    // Inspected by its business key, the instance and its variable keep their digits (#841 M1), as
    // its variables do, a name it lacks refused (M3), and its instance screen (#919).
    probes: [
      board(undefined, DETAIL),
      INSTANCE_PROBE,
      inspectProbe({ businessKey: "ORD-1001", includeVariables: true }, DETAIL),
      ...LISTED_VARIABLES,
    ],
  },
]

const CAMUNDA_8: readonly PinnedCase[] = [
  {
    name: "token-endpoint-refusal",
    engine: restRoot(always(refusingTheClient)),
    signIn: clientCredentials,
    probes: [BOARD_PROBE, board(59), board(61)],
  },
  {
    name: "token-endpoint-rate-limit",
    engine: restRoot(rateLimitedOnce),
    signIn: clientCredentials,
    probes: [BOARD_PROBE, board(29), board(31)],
  },
  {
    name: "unauthorized-renewed",
    engine: restRoot(() => issuing(["tok-old-1", "tok-new-2"], acceptingOnly("tok-new-2"))),
    signIn: clientCredentials,
    probes: [BOARD_PROBE, board(31)],
  },
  {
    name: "unauthorized-after-the-one-retry",
    engine: restRoot(() => issuing(["tok-one-1", "tok-two-2", "tok-three-3"], refusingEveryToken)),
    signIn: clientCredentials,
    probes: [BOARD_PROBE, board(31)],
  },
  { name: "version-below-the-floor", engine: restRoot(always(belowTheFloor)) },
  { name: "url-of-operate", engine: restRoot(always(operateInsteadOfV2), "/operate") },
  {
    name: "no-secondary-storage",
    engine: restRoot(always(withoutSecondaryStorage)),
    // The version read passes, the board's engine fails at its definitions, as an instance read
    // of the adapter's does.
    probes: [board(undefined, DETAIL)],
  },
  {
    name: "statistics-past-10000-rows",
    engine: restRoot(always(statisticsPastTheCap)),
    // The engine screen lists the cluster's processes, as the adapter's listDefinitions does; the
    // board's engine counts nothing where that read fails.
    probes: [ENGINE_SCREEN, BOARD_PROBE],
  },
]

/** A ticket draft of `incidentId` (#841 M4), as the model asks for one. */
const draftOf = (incidentId: string): Probe => ({
  tool: "engine_format_incident_issue",
  arguments: { engine: ENGINE, incidentId },
})

const TOOLS: readonly PinnedCase[] = [
  {
    name: "incident-resolved",
    engine: restRoot(always(resolvedIncident)),
    probes: [draftOf(RESOLVED_INCIDENT_KEY)],
  },
  {
    name: "incident-of-a-version-gone",
    engine: restRoot(always(incidentOfAVersionGone)),
    probes: [draftOf(VERSION_GONE_INCIDENT_KEY)],
  },
  {
    name: "incident-unknown",
    engine: restRoot(always(missingIncident)),
    probes: [draftOf(UNKNOWN_INCIDENT_KEY)],
  },
  {
    name: "incident-id-of-camunda-7",
    engine: restRoot(always(clusterWorld)),
    probes: [draftOf("inc-1")],
  },
]

const PINNED: readonly PinnedCase[] = [...SHARED, ...CAMUNDA_8, ...TOOLS]

let boardsDir: string

beforeAll(() => {
  boardsDir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-c8-goldens-"))
  fs.writeFileSync(path.join(boardsDir, `${BOARD}.board.json`), JSON.stringify(BOARD_FILE))
})

afterAll(() => {
  fs.rmSync(boardsDir, { recursive: true, force: true })
})

beforeEach(() => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: CLOCK_START })
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("what the server reports when a Camunda 8 cluster's call fails", () => {
  it.each(PINNED.map((pinned) => [pinned.name, pinned] as const))("%s", async (name, pinned) => {
    assertGolden(name, withoutPorts(await goldenOf(pinned, boardsDir)), ERROR_PATH_C8_DIR)
  })

  it("the README names every case, and exactly the pinned ones have a golden", () => {
    expectReadmeMatches(
      ERROR_PATH_C8_DIR,
      [...PINNED, ...WRITE_CASES].map((pinned) => pinned.name),
      [...ERROR_PATH_CASES, ...CAMUNDA_8_CASES, ...TOOL_CASES],
    )
  })

  it("refuses a fixed bearer token on a Camunda 8 profile at boot, and sends nothing", async () => {
    const engine = await startC8Engine(clusterWorld)
    try {
      const profile = {
        url: `${engine.origin}/v2`,
        flavor: "camunda8",
        auth: { type: "bearer", tokenEnv: "ENGINE_SECRET_C8_TOKEN" },
      }
      const refusal = await bootOver(boardsDir, profile, {
        ENGINE_SECRET_C8_TOKEN: "tok-demo-123",
      }).then(
        () => "booted",
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      )
      expect(refusal).toBe(
        'ENGINES_JSON: no profile is usable. Profile "c8" (ENGINES_JSON) is refused: This ' +
          "server cannot sign in to a Camunda 8 engine with this auth.type: it signs in with " +
          "none, basic or clientCredentials, whose tokens it gets itself.",
      )
      expect(engine.requests).toEqual([])
    } finally {
      await engine.close()
    }
  })
})

describe("the engine list over a Camunda 8 engine beside a Camunda 7 one", () => {
  it("engine_list_engines", async () => {
    const engine = await startC8Engine(clusterWorld)
    const profiles = {
      "prod-eu": { url: "http://localhost:1/engine-rest", flavor: "cibseven", environment: "prod" },
      [ENGINE]: {
        auth: clientCredentials(engine.origin).auth,
        url: `${engine.origin}/v2`,
        flavor: "camunda8",
        environment: "prod",
        cockpitUrl: "https://operate.example.com/operate",
      },
    }
    try {
      const server = await bootServer({
        env: {
          ENGINE_BASE_URL: undefined,
          ENGINES_JSON: JSON.stringify({ profiles }),
          ENGINE_BOARDS_DIR: boardsDir,
          ...clientCredentials(engine.origin).secrets,
        },
      })
      try {
        const args = {}
        const result = await server.client.callTool({
          name: "engine_list_engines",
          arguments: args,
        })
        const golden = {
          tool: "engine_list_engines",
          arguments: args,
          profiles,
          result: modelResult(result),
          sent: c8SentLines(engine.requests),
        }
        assertGolden("engine_list_engines-c8", withoutPorts(golden), OUTPUT_DIR)
      } finally {
        await server.close()
      }
    } finally {
      await engine.close()
    }
  })
})

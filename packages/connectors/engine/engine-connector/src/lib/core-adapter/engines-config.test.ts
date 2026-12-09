/**
 * The connector's engine suites stay in place although `pnpm test` runs none of them: the
 * pinned `test:engines` script loads vitest.engines.config.ts, which runs every engine suite of
 * the package, the Camunda 7 ones and the Camunda 8 one, and switches none off; each suite
 * starts the image `PULSE_ENGINE_IMAGE` names by its dialect, so a typo fails rather than
 * passing as a skipped run; the recording script of c7-core's status engine is none of them and
 * records only in its own run (`record:status-world`); the Camunda 8 suite's stack is the C8
 * adapter's, trimmed; and CI's Camunda 8 legs run that suite in two steps, each setting every
 * variable it reads from the leg, so the server's wire signs in with Basic on the pull request legs
 * and with every security the suite knows across the legs, and runs the tenant laws with
 * multi-tenancy where the leg runs the adapter's.
 */

import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { describe, expect, it } from "vitest"
import { configDefaults } from "vitest/config"
import { C8_STACK } from "./c8-stack.test-support.js"
import { DEFAULT_ENGINE_IMAGE, engineImageOf } from "./engine-image.test-support.js"

type Options = Readonly<Record<string, unknown>>

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url))
/** The C8 adapter's stack, of which the connector's Camunda 8 suite starts a trimmed copy. */
const ADAPTER_STACK = join(PACKAGE_ROOT, "../../c8/c8-adapter/test/support")
const ENGINE_SUITES = "src/**/*.engine.test.ts"
/** The Camunda 8 legs of CI, and the command their connector step runs. */
const CAMUNDA8_WORKFLOW = join(PACKAGE_ROOT, "../../../../.github/workflows/engines-camunda8.yml")
const CONNECTOR_RUN = "--filter @miragon/pulse-engine-connector run test:engines"
/**
 * The env of those steps (an expression by its inside): the leg's image, storage and the security of
 * the server's wire, its own field, single; then the tenant laws' security, with multi-tenancy. A
 * variable left out falls back to its default in c8-cluster.test-support.ts, and the step would
 * pass on the wrong cluster.
 */
const CONNECTOR_ENV = {
  PULSE_ENGINE_IMAGE: "matrix.image",
  PULSE_C8_STORAGE: "matrix.leg.storage",
  PULSE_C8_SECURITY: "matrix.leg.wire",
  PULSE_C8_TENANCY: "single",
}
const CONNECTOR_TENANT_ENV = {
  ...CONNECTOR_ENV,
  PULSE_C8_SECURITY: "matrix.leg.tenants",
  PULSE_C8_TENANCY: "multi",
}
/** Options that would let an engine run pass without running a suite. */
const SWITCHES = ["passWithNoTests", "allowOnly", "bail", "testNamePattern", "projects"]

const optionsOf = (value: unknown): Options =>
  typeof value === "object" && value !== null ? (value as Options) : {}

const filesOf = (patterns: unknown) =>
  globSync(
    [patterns].flat().filter((pattern) => typeof pattern === "string"),
    { cwd: PACKAGE_ROOT },
  ).sort()

const adapterFile = (name: string): Readonly<Record<string, unknown>> =>
  JSON.parse(readFileSync(join(ADAPTER_STACK, name), "utf8")) as Readonly<Record<string, unknown>>

const clientsOf = (realm: Readonly<Record<string, unknown>>) =>
  new Map((realm.clients as readonly { readonly clientId: string }[]).map((c) => [c.clientId, c]))

/** Each step of the workflow, as its text: a step starts with a dash at the steps' indent. */
const stepsOf = (workflow: string) => workflow.split(/\n {6}- /).slice(1)

/** A step's env, each `${{ … }}` value read as its inside. */
function envOf(step: string): Readonly<Record<string, string>> {
  const block = /^ {8}env:\n((?: {10}.*\n?)+)/m.exec(step)?.[1] ?? ""
  const env = [...block.matchAll(/^ {10}(\w+): (.+)$/gm)].map(
    ([, variable = "", value = ""]): [string, string] => [
      variable,
      value.replace(/^\$\{\{\s*(.*?)\s*\}\}$/, "$1"),
    ],
  )
  return Object.fromEntries(env)
}

/** The fields of CI's Camunda 8 legs, the pull request ones and the nightly ones, by the matrix. */
function legsOf(workflow: string) {
  const [, pullRequest = "[]", nightly = "[]"] =
    /inputs\.legs == 'pull-request'\s*&&\s*'([^']*)'\s*\|\|\s*'([^']*)'/.exec(workflow) ?? []
  const fields = (legs: string) => JSON.parse(legs) as readonly Readonly<Record<string, string>>[]
  return { pullRequest: fields(pullRequest), nightly: fields(nightly) }
}

async function engineConfig(): Promise<Options> {
  const file = pathToFileURL(join(PACKAGE_ROOT, "vitest.engines.config.ts")).href
  const loaded = (await import(file)) as { readonly default: unknown }
  return optionsOf(optionsOf(loaded.default).test)
}

describe("the config that runs the connector's engine suites", () => {
  it("is the one the pinned test:engines script loads", () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as {
      readonly scripts: Readonly<Record<string, string>>
    }
    expect(manifest.scripts["test:engines"]).toBe("vitest run --config vitest.engines.config.ts")
  })

  it("runs every engine suite, the Camunda 7 ones and the Camunda 8 one, and switches none off", async () => {
    const config = await engineConfig()
    expect(filesOf(ENGINE_SUITES)).toEqual([
      "src/lib/core-adapter/c7-runtime.engine.test.ts",
      "src/lib/core-adapter/c8-runtime.engine.test.ts",
      "src/lib/core-adapter/status-world.engine.test.ts",
    ])
    expect(filesOf(config.include)).toEqual(filesOf(ENGINE_SUITES))
    expect(config.exclude).toEqual([...configDefaults.exclude])
    for (const option of SWITCHES) {
      expect(config[option], option).toBeUndefined()
    }
  })

  it("runs the Camunda 8 suite in CI's Camunda 8 legs in two steps, each setting every variable it reads", () => {
    const workflow = readFileSync(CAMUNDA8_WORKFLOW, "utf8")
    const steps = stepsOf(workflow).filter((step) => step.includes(CONNECTOR_RUN))
    const suite = ["c8-runtime.engine.test.ts", "c8-cluster.test-support.ts"]
      .map((file) => readFileSync(join(PACKAGE_ROOT, "src/lib/core-adapter", file), "utf8"))
      .join("\n")
    const read = [...suite.matchAll(/process\.env\.(\w+)|choiceOf\("(\w+)"/g)].map(
      ([, env, choice]) => env ?? choice,
    )
    expect(read.sort()).toEqual([
      "PULSE_C8_SECURITY",
      "PULSE_C8_STORAGE",
      "PULSE_C8_TENANCY",
      "PULSE_ENGINE_IMAGE",
    ])
    expect(steps.map(envOf)).toEqual([CONNECTOR_ENV, CONNECTOR_TENANT_ENV])
    expect(Object.keys(CONNECTOR_ENV).sort()).toEqual(read)
  })

  it("signs the server's wire in with Basic on the pull request legs and every security in CI", () => {
    const { pullRequest, nightly } = legsOf(readFileSync(CAMUNDA8_WORKFLOW, "utf8"))
    const wires = (legs: typeof pullRequest) => new Set(legs.map(({ wire }) => wire))
    expect(wires(pullRequest)).toEqual(new Set(["basic"]))
    expect(wires([...pullRequest, ...nightly])).toEqual(new Set(Object.keys(C8_STACK.security)))
  })

  it("leaves the recording script of c7-core's status engine to record:status-world alone", async () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as {
      readonly scripts: Readonly<Record<string, string>>
    }
    expect(manifest.scripts["record:status-world"]).toBe(
      "RECORD_STATUS_WORLD=1 vitest run src/lib/core-adapter/status-world.record.test.ts " +
        "--coverage.enabled=false",
    )
    expect(filesOf((await engineConfig()).include)).not.toContain(
      "src/lib/core-adapter/status-world.record.test.ts",
    )
  })
})

describe("engineImageOf", () => {
  it("reads a Camunda 7 engine by its vendor's flavor, Operaton 2.1.5 without an image", () => {
    expect(engineImageOf(undefined)).toEqual({
      name: DEFAULT_ENGINE_IMAGE,
      dialect: "c7",
      flavor: "operaton",
    })
    expect(engineImageOf(" ")).toMatchObject({ name: "operaton/operaton:2.1.5" })
    expect(engineImageOf("cibseven/cibseven:run-3.0.0")).toEqual({
      name: "cibseven/cibseven:run-3.0.0",
      dialect: "c7",
      flavor: "cibseven",
    })
  })

  it("reads camunda/camunda as a Camunda 8 cluster, by tag or digest", () => {
    for (const name of ["camunda/camunda:8.10.9", "camunda/camunda@sha256:0123"]) {
      expect(engineImageOf(name)).toEqual({ name, dialect: "c8" })
    }
  })

  it("refuses an image of neither dialect, so a typo never passes as a skipped run", () => {
    for (const name of [
      "camunda/camunda-bpm-platform:7.24.0",
      "operaton/operaton",
      "pulse-cibseven:latest",
      "docker.io/camunda/camunda:8.10.9",
    ]) {
      expect(() => engineImageOf(name), name).toThrow(
        `PULSE_ENGINE_IMAGE names ${name}, which is neither a Camunda 7 engine the suites start`,
      )
    }
  })
})

describe("the Camunda 8 stack of the connector's suite", () => {
  const settings = adapterFile("cluster-settings.json")

  it("starts the C8 adapter's Keycloak and Elasticsearch with their environments", () => {
    expect(settings.images).toMatchObject(C8_STACK.images)
    for (const container of ["camunda", "keycloak", "elasticsearch"] as const) {
      expect(C8_STACK[container], container).toEqual(settings[container])
    }
    expect(C8_STACK.storage).toEqual(settings.storage)
    expect(C8_STACK.tenancy).toEqual(settings.tenancy)
    expect(Object.keys(C8_STACK.security)).toEqual(Object.keys(settings.security as object))
  })

  it("secures the cluster as the C8 adapter's does, with its logins that seed, read and write", () => {
    const adapterSecurity = settings.security as Readonly<Record<string, object>>
    for (const [name, environment] of Object.entries(C8_STACK.security)) {
      expect(adapterSecurity[name], name).toMatchObject(environment)
    }
  })

  it("imports the C8 adapter's realm, trimmed to the cluster's client and those three logins", () => {
    const { clients, ...realm } = C8_STACK.realm
    const adapterRealm = adapterFile("keycloak-realm.json")
    const adapterClients = clientsOf(adapterRealm)
    expect(adapterRealm).toMatchObject(realm)
    expect(clients.map(({ clientId }) => clientId)).toEqual([
      "camunda-app",
      "pulse-seed",
      "pulse-reader",
      "pulse-writer",
    ])
    for (const client of clients) {
      expect(client, client.clientId).toEqual(adapterClients.get(client.clientId))
    }
  })
})

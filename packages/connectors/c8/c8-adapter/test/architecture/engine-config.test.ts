import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { describe, expect, test } from "vitest"

type Options = Readonly<Record<string, unknown>>

const PACKAGE_ROOT = fileURLToPath(new URL("../../", import.meta.url))
const CAMUNDA8_WORKFLOW = join(PACKAGE_ROOT, "../../../../.github/workflows/engines-camunda8.yml")

const ENGINE_TESTS = "test/**/*.engine.test.ts"
const SWITCHES = ["passWithNoTests", "allowOnly", "bail", "testNamePattern", "include", "exclude"]

const COMMAND_OF_CI_ADAPTER_STEPS = "--filter @miragon/pulse-c8-adapter run test:engines"
const STEP_INDENT = /\n {6}- /
const STEP_ENV_BLOCK = /^ {8}env:\n((?: {10}.*\n?)+)/m
const STEP_ENV_LINE = /^ {10}(\w+): (.+)$/gm
const WORKFLOW_EXPRESSION = /^\$\{\{\s*(.*?)\s*\}\}$/

const AUTHORIZATION = /^CAMUNDA_SECURITY_INITIALIZATION_AUTHORIZATIONS_(\d+)_(\w+)$/
const PERSON_PERMISSIONS =
  "READ_PROCESS_DEFINITION,READ_PROCESS_INSTANCE,READ_USER_TASK,UPDATE_PROCESS_INSTANCE"
const CAMUNDA_AUDIENCE_MAPPER = {
  name: "aud",
  protocol: "openid-connect",
  protocolMapper: "oidc-audience-mapper",
  config: { "included.custom.audience": "camunda", "access.token.claim": "true" },
}

const ENV_OF_EACH_CI_ADAPTER_STEP_BY_NAME = {
  "Adapter conformance (packages/connectors/c8/c8-adapter)": {
    PULSE_ENGINE_IMAGE: "matrix.image",
    PULSE_C8_STORAGE: "matrix.leg.storage",
    PULSE_C8_SECURITY: "matrix.leg.security",
    PULSE_C8_TENANCY: "single",
  },
  "Tenant laws (packages/connectors/c8/c8-adapter, multi-tenancy)": {
    PULSE_ENGINE_IMAGE: "matrix.image",
    PULSE_C8_STORAGE: "matrix.leg.storage",
    PULSE_C8_SECURITY: "matrix.leg.tenants",
    PULSE_C8_TENANCY: "multi",
  },
}

function filesOf(patterns: unknown): string[] {
  const globs = [patterns].flat().filter((pattern) => typeof pattern === "string")
  return globSync(globs, { cwd: PACKAGE_ROOT }).sort()
}

function optionsOf(value: unknown): Options {
  return typeof value === "object" && value !== null ? (value as Options) : {}
}

function stepTextsOf(workflow: string): string[] {
  return workflow.split(STEP_INDENT).slice(1)
}

function nameAndEnvOfStep(step: string): readonly [string, Readonly<Record<string, string>>] {
  const name = /^(?:name: )?(.*)$/m.exec(step)?.[1] ?? ""
  const envBlock = STEP_ENV_BLOCK.exec(step)?.[1] ?? ""
  const envWithExpressionsByTheirInside = [...envBlock.matchAll(STEP_ENV_LINE)].map(
    ([, variable = "", value = ""]): [string, string] => [
      variable,
      value.replace(WORKFLOW_EXPRESSION, "$1"),
    ],
  )
  return [name, Object.fromEntries(envWithExpressionsByTheirInside)]
}

async function configOf(file: string): Promise<Options> {
  const loaded = (await import(pathToFileURL(join(PACKAGE_ROOT, file)).href)) as {
    readonly default: unknown
  }
  return optionsOf(loaded.default)
}

function supportFileOf(file: string): Options {
  return optionsOf(JSON.parse(readFileSync(join(PACKAGE_ROOT, "test/support", file), "utf8")))
}

function authorizationsOf(environment: Options): ReadonlyMap<number, Options> {
  const byIndex = new Map<number, Options>()
  for (const [variable, value] of Object.entries(environment)) {
    const [, index, field] = AUTHORIZATION.exec(variable) ?? []
    if (index !== undefined && field !== undefined) {
      byIndex.set(Number(index), { ...byIndex.get(Number(index)), [field]: value })
    }
  }
  return byIndex
}

describe("the config that runs the adapter on a Camunda 8 cluster, in CI's Camunda 8 legs too", () => {
  test("is the one the pinned test:engines script loads", () => {
    const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as {
      readonly scripts: Readonly<Record<string, string>>
    }
    expect(manifest.scripts["test:engines"]).toBe("vitest run --config vitest.engines.config.ts")
  })

  test("runs in CI's Camunda 8 legs in two steps, each setting every variable the cluster's start reads", () => {
    const workflow = readFileSync(CAMUNDA8_WORKFLOW, "utf8")
    const start = readFileSync(join(PACKAGE_ROOT, "test/support/engine-container.ts"), "utf8")
    const read = [...start.matchAll(/process\.env\.(\w+)|choiceOf\("(\w+)"/g)].map(
      ([, env, choice]) => env ?? choice,
    )
    expect(read.sort()).toEqual([
      "PULSE_C8_SECURITY",
      "PULSE_C8_STORAGE",
      "PULSE_C8_TENANCY",
      "PULSE_ENGINE_IMAGE",
    ])
    const adapterSteps = stepTextsOf(workflow).filter((step) =>
      step.includes(COMMAND_OF_CI_ADAPTER_STEPS),
    )
    expect(Object.fromEntries(adapterSteps.map(nameAndEnvOfStep))).toEqual(
      ENV_OF_EACH_CI_ADAPTER_STEP_BY_NAME,
    )
    for (const [name, env] of Object.entries(ENV_OF_EACH_CI_ADAPTER_STEP_BY_NAME)) {
      expect(Object.keys(env).sort(), name).toEqual(read)
    }
  })

  test("runs every engine test, at least one, in one project that switches nothing off", async () => {
    const root = optionsOf((await configOf("vitest.engines.config.ts")).test)
    const projects = [root.projects].flat()
    expect(projects).toHaveLength(1)
    const project = optionsOf(optionsOf(projects[0]).test)
    expect(Object.keys(project).sort()).toEqual([
      "environment",
      "hookTimeout",
      "include",
      "name",
      "testTimeout",
    ])
    expect(filesOf(ENGINE_TESTS).length).toBeGreaterThan(0)
    expect(filesOf(project.include)).toEqual(filesOf(ENGINE_TESTS))
    for (const option of SWITCHES) {
      expect(root[option], option).toBeUndefined()
    }
  })

  test("signs the persons alice and bob in with OIDC through the public client pulse-person, alice with a user's grants and bob and pulse-person with none", () => {
    const oidc = optionsOf(optionsOf(supportFileOf("cluster-settings.json").security).oidc)
    const grants = authorizationsOf(oidc)
    expect(oidc.CAMUNDA_SECURITY_AUTHENTICATION_OIDC_CLIENTIDCLAIM).toBe("client_id")
    expect([...grants.keys()]).toEqual([...grants.keys()].map((_, position) => position))
    expect([...grants.values()].filter((grant) => grant.OWNER_ID === "alice")).toEqual([
      {
        OWNER_TYPE: "USER",
        OWNER_ID: "alice",
        RESOURCE_TYPE: "PROCESS_DEFINITION",
        RESOURCE_ID: "*",
        PERMISSIONS: PERSON_PERMISSIONS,
      },
    ])
    expect(Object.values(oidc)).not.toContain("pulse-person")
    expect(Object.values(oidc)).not.toContain("bob")
    const realm = supportFileOf("keycloak-realm.json")
    const clients = [realm.clients].flat().map(optionsOf)
    expect(clients.find(({ clientId }) => clientId === "pulse-person")).toEqual({
      clientId: "pulse-person",
      enabled: true,
      publicClient: true,
      standardFlowEnabled: true,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      redirectUris: ["http://127.0.0.1/callback"],
      attributes: { "pkce.code.challenge.method": "S256" },
      protocolMappers: [CAMUNDA_AUDIENCE_MAPPER],
    })
    const users = [realm.users].flat().map(optionsOf)
    expect(users.map(({ username }) => username)).toEqual(["alice", "bob"])
    for (const user of users) {
      const name = String(user.username)
      expect(user, name).toEqual({
        username: name,
        enabled: true,
        emailVerified: true,
        email: `${name}@example.com`,
        firstName: expect.stringMatching(/\S/) as unknown,
        lastName: expect.stringMatching(/\S/) as unknown,
        credentials: [{ type: "password", value: `${name}-password`, temporary: false }],
        requiredActions: [],
        realmRoles: ["default-roles-pulse"],
      })
    }
  })
})

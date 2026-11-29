import { EngineSetups, type EngineSetup } from "@miragon/pulse-runtime-view/host-kit"
import { describe, expect, test, vi } from "vitest"
import { ScriptedPrompts } from "./support/scripted-prompts.js"

vi.mock("vscode", () => ({}))

const { SetupSteps } = await import("../../src/host/commands/setup-steps.js")

const SAVE = "$(check) Save and connect"
const CLUSTER = "12345678-90ab-cdef-1234-567890abcdef"
const TAKEN = new Set(["shop-dev"])
const SAAS_ANSWERS = [
  "bru-2",
  CLUSTER.toUpperCase(),
  " client-id ",
  " s3cret ",
  "zeebe.camunda.io",
  "saas-bru-2",
  "Test",
]
const OPEN_ANSWERS = ["http://localhost:18088/v2", "", "No login", "c8-localhost", "Test"]

function setupOf(kind: string): EngineSetup {
  const setup = EngineSetups.of(kind, TAKEN)
  if (setup === undefined) {
    throw new Error(`no setup ${kind}`)
  }
  return setup
}

async function asked(kind: string, answers: readonly (string | undefined)[]) {
  const prompts = new ScriptedPrompts(answers)
  const values = await new SetupSteps(prompts).ask(setupOf(kind))
  return { prompts, values }
}

describe("the Add Engine steps", () => {
  test("ask each value with its step and count, then save what the review shows", async () => {
    const { prompts, values } = await asked("saas", [...SAAS_ANSWERS, SAVE])

    expect(prompts.titles()).toEqual([
      "Camunda 8 SaaS: Region (1/7)",
      "Camunda 8 SaaS: Cluster ID (2/7)",
      "Camunda 8 SaaS: Client ID (3/7)",
      "Camunda 8 SaaS: Client secret (4/7)",
      "Camunda 8 SaaS: Audience (5/7)",
      "Camunda 8 SaaS: Name (6/7)",
      "Camunda 8 SaaS: Environment (7/7)",
      "Camunda 8 SaaS: check the details",
    ])
    expect(values).toEqual({
      region: "bru-2",
      clusterId: CLUSTER.toUpperCase(),
      clientId: "client-id",
      clientSecret: " s3cret ",
      audience: "zeebe.camunda.io",
      name: "saas-bru-2",
      environment: "test",
    })
  })

  test("review every value with the secret hidden and say what saving does", async () => {
    const { prompts } = await asked("saas", [...SAAS_ANSWERS, SAVE])
    const review = prompts.asked.at(-1)

    expect(review?.items).toEqual([
      SAVE,
      "Region",
      "Cluster ID",
      "Client ID",
      "Client secret",
      "Audience",
      "Name",
      "Environment",
    ])
    expect(review?.descriptions).toEqual([
      undefined,
      "bru-2",
      CLUSTER.toUpperCase(),
      "client-id",
      "hidden",
      "zeebe.camunda.io",
      "saas-bru-2",
      "Test",
    ])
    expect(review?.details?.[0]).toBe(
      "Writes .pulse.json and keeps the secret in VS Code's secret storage.",
    )
    expect(review?.question).toBe("Pick a value to change it, or save.")
  })

  test("mask the secret's input box, start from the suggestions and check each answer", async () => {
    const { prompts } = await asked("saas", [...SAAS_ANSWERS, SAVE])

    expect(prompts.inputOf("Client secret").password).toBe(true)
    expect(prompts.inputOf("Region").password).toBe(false)
    expect(prompts.inputOf("Audience").value).toBe("zeebe.camunda.io")
    expect(prompts.inputOf("Name").value).toBe("saas-bru-2")
    expect(prompts.inputOf("Name").validate("shop-dev")).toBe(
      "Pulse already reads an engine named shop-dev. Choose another name.",
    )
    expect(prompts.inputOf("Cluster ID").validate("x")).toBe(
      `Enter the cluster ID, a UUID such as ${CLUSTER}.`,
    )
  })

  test("say that saving reads the engine once when no step asked for a secret", async () => {
    const { prompts } = await asked("selfManaged", [...OPEN_ANSWERS, SAVE])

    expect(prompts.asked.at(-1)?.details?.[0]).toBe("Writes .pulse.json and reads the engine once.")
  })

  test("change a value from the review, start its box from the value and keep the rest", async () => {
    const { prompts, values } = await asked("saas", [...SAAS_ANSWERS, "Region", "jfk-1", SAVE])

    expect(prompts.inputOf("Region").value).toBe("")
    expect(prompts.asked.at(-2)?.input?.value).toBe("bru-2")
    expect(values).toMatchObject({ region: "jfk-1", name: "saas-bru-2" })
  })

  test("ask what a login picked from the review needs, and keep the values when that stops", async () => {
    const changed = await asked("selfManaged", [
      ...OPEN_ANSWERS,
      "Login",
      "Basic auth",
      "reader",
      "reader-password",
      SAVE,
    ])
    const stopped = await asked("selfManaged", [
      ...OPEN_ANSWERS,
      "Login",
      "Basic auth",
      undefined,
      SAVE,
    ])

    expect(changed.values).toMatchObject({
      login: "basic",
      username: "reader",
      password: "reader-password",
    })
    expect(changed.prompts.titles()).toContain("Camunda 8 Self-Managed: Username (4/7)")
    expect(stopped.values).toMatchObject({ login: "none" })
    expect(stopped.values).not.toHaveProperty("username")
  })

  test("keep the values when a change from the review is left with Escape", async () => {
    const { values } = await asked("saas", [...SAAS_ANSWERS, "Region", undefined, SAVE])

    expect(values).toMatchObject({ region: "bru-2" })
  })

  test.each([0, 3, 6, 7])("stop without values when Escape ends step %i", async (step) => {
    const answers = [...SAAS_ANSWERS.slice(0, step), undefined]

    expect((await asked("saas", answers)).values).toBeUndefined()
  })
})

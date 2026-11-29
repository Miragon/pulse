import { RuntimeError, type EngineInfo } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  adding,
  CLUSTER,
  ENGINE,
  FILE,
  profiles,
  SAAS,
  SAVE,
} from "./support/add-engine-harness.js"
import { fake, reset } from "./support/add-engine-vscode.js"

vi.mock("vscode", () => import("./support/add-engine-vscode.js"))

const REFUSED = new RuntimeError(
  "unauthorized",
  "The token endpoint refused the client ID or secret (HTTP 401).",
)

beforeEach(() => {
  reset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("Add Engine", () => {
  test("saves a SaaS cluster's secret, its profile and its class in that order, then reads it once", async () => {
    await adding([...SAAS, "Test", SAVE]).command.run()

    expect(fake.log).toEqual([
      `secret saas-bru-2 client-id ${FILE}`,
      `write ${FILE}`,
      'settings environments {"shop-prod":"production","saas-bru-2":"test"} global',
      "reload",
      "activate saas-bru-2",
    ])
    expect(profiles()).toEqual({
      "saas-bru-2": {
        url: `https://bru-2.api.camunda.io/${CLUSTER}/v2`,
        cockpitUrl: `https://bru-2.api.camunda.io/${CLUSTER}/operate`,
        flavor: "camunda8",
        auth: {
          type: "clientCredentials",
          tokenEndpoint: "https://login.cloud.camunda.io/oauth/token",
          audience: "zeebe.camunda.io",
        },
      },
    })
    expect(fake.files.get(FILE)).not.toMatch(/s3cret|client-id/)
    expect(fake.window.showInformationMessage).toHaveBeenCalledWith(
      "Pulse reads saas-bru-2: Camunda 8 8.9.28.",
    )
    expect(fake.commands.executeCommand).toHaveBeenCalledWith(
      "pulse.openEngineOverview",
      "saas-bru-2",
    )
  })

  test("writes production to the user settings and nothing for an engine without a setting", async () => {
    await adding([...SAAS, "Production", SAVE]).command.run()
    expect(fake.log).toContain(
      'settings environments {"shop-prod":"production","saas-bru-2":"production"} global',
    )

    fake.log.length = 0
    fake.files.clear()
    await adding([...SAAS, "No setting", SAVE]).command.run()
    expect(fake.log.some((line) => line.startsWith("settings"))).toBe(false)
  })

  test("words a failed read in Pulse's words and saves the changed details over the first ones", async () => {
    const describe = vi
      .fn<() => Promise<EngineInfo>>()
      .mockRejectedValueOnce(REFUSED)
      .mockImplementation(ENGINE)
    fake.window.showErrorMessage.mockResolvedValueOnce("Change the details")
    const { command } = adding(
      [...SAAS, "Test", SAVE, "Name", "saas", "Client secret", "right-secret", SAVE],
      describe,
    )

    await command.run()

    expect(fake.window.showErrorMessage).toHaveBeenCalledWith(
      "saas-bru-2 rejected the credentials. The token endpoint refused the client ID or secret (HTTP 401).",
      "Change the details",
      "Open .pulse.json",
    )
    expect(Object.keys(profiles())).toEqual(["saas"])
    expect(fake.commands.executeCommand).toHaveBeenCalledWith("pulse.openEngineOverview", "saas")
  })

  test("leaves a project file that isn't JSON as it is and offers to open it", async () => {
    fake.files.set(FILE, "{ not json")
    fake.window.showErrorMessage.mockResolvedValueOnce("Open .pulse.json")
    const { command, openFile } = adding([...SAAS, "Test", SAVE])

    await command.run()

    expect(fake.window.showErrorMessage).toHaveBeenCalledWith(
      "Pulse adds nothing to .pulse.json. The text is not valid JSON (line 1, column 3).",
      "Change the details",
      "Open .pulse.json",
    )
    expect(fake.files.get(FILE)).toBe("{ not json")
    expect(openFile).toHaveBeenCalledWith(FILE)
    expect(fake.log).toEqual([])
  })

  test("asks to rename a project file of the former name instead of writing a second one", async () => {
    fake.files.set("/work/.pulse-cli.json", '{"profiles":{}}')

    await adding([...SAAS, "Test", SAVE]).command.run()

    expect(fake.window.showErrorMessage.mock.calls[0]?.[0]).toContain(
      "This folder holds .pulse-cli.json: rename it to .pulse.json first",
    )
    expect(fake.log).toEqual([])
  })

  test("refuses credentials over plain HTTP outside this machine before it saves anything", async () => {
    const { command } = adding([
      "Camunda 8 Self-Managed",
      "http://camunda.example.com/v2",
      "",
      "Basic auth",
      "reader",
      "reader-password",
      "c8-camunda",
      "Test",
      SAVE,
    ])

    await command.run()

    expect(fake.window.showErrorMessage).toHaveBeenCalledWith(
      "Pulse adds nothing to .pulse.json. c8-camunda would send basic credentials over plain HTTP. Use an https endpoint.",
      "Change the details",
      "Open .pulse.json",
    )
    expect(fake.log).toEqual([])
  })

  test("says so when another file names the engine too and Pulse reads that one", async () => {
    const { command } = adding([...SAAS, "Test", SAVE], ENGINE, "/home/me/config.json")

    await command.run()

    expect(fake.window.showErrorMessage.mock.calls[0]?.[0]).toBe(
      "Pulse reads another engine named saas-bru-2: your CLI config or another .pulse.json names one too. Choose another name.",
    )
  })

  test("opens Configure Engines for the Camunda 7 family, with a folder or without", async () => {
    fake.folders = []
    const { command, openFile } = adding(["Camunda 7, Operaton or CIB seven"])

    await command.run()

    expect(openFile).toHaveBeenCalledWith()
    expect(fake.log).toEqual([])
  })

  test("needs a folder for a cluster, and asks for one only when there are several", async () => {
    fake.folders = []
    await adding(["Camunda 8 SaaS"]).command.run()
    expect(fake.window.showInformationMessage).toHaveBeenCalledWith(
      "Add Engine writes the engine into .pulse.json of a folder. Open a folder, or add the profile to your CLI config with Configure Engines.",
    )

    fake.folders = [{ uri: { fsPath: "/work" } }, { uri: { fsPath: "/other" } }]
    fake.window.showWorkspaceFolderPick.mockResolvedValueOnce(undefined)
    await adding(["Camunda 8 SaaS"]).command.run()
    expect(fake.window.showWorkspaceFolderPick).toHaveBeenCalledOnce()
    expect(fake.log).toEqual([])
  })

  test("adds nothing while PULSE_CLI_CONFIG names the one file Pulse reads", async () => {
    vi.stubEnv("PULSE_CLI_CONFIG", "/home/me/pulse.json")

    await adding(["Camunda 8 SaaS"]).command.run()

    expect(fake.window.showWarningMessage).toHaveBeenCalledWith(
      "PULSE_CLI_CONFIG names /home/me/pulse.json, so Pulse reads no .pulse.json and would not show an engine added there. Add its profile to that file with Configure Engines.",
    )
    expect(fake.log).toEqual([])
  })

  test("does nothing when the first question is left with Escape", async () => {
    const { command, openFile } = adding([undefined])

    await command.run()

    expect(openFile).not.toHaveBeenCalled()
    expect(fake.log).toEqual([])
  })
})

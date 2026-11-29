import { RuntimeError, type EngineInfo } from "@miragon/pulse-engine-core"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { adding, ENGINE, FILE, profiles, SAAS, SAVE } from "./support/add-engine-harness.js"
import { fake, reset } from "./support/add-engine-vscode.js"

vi.mock("vscode", () => import("./support/add-engine-vscode.js"))

const TEAM_FILE =
  '{\n  "profiles": {\n    "prod": { "url": "https://prod.example.com/v2" }\n  }\n}\n'
const BEFORE = { "shop-prod": "production" }

function failingOnce(): () => Promise<EngineInfo> {
  return vi
    .fn<() => Promise<EngineInfo>>()
    .mockRejectedValueOnce(new RuntimeError("unauthorized", "The token endpoint refused it."))
    .mockImplementation(ENGINE)
}

function settingsWritten(): string[] {
  return fake.log.filter((line) => line.startsWith("settings"))
}

beforeEach(() => {
  reset()
})

describe("Add Engine with a project file it can't read", () => {
  test.each(["NoPermissions", "Unavailable"])(
    "writes nothing on %s, neither the file nor the secret nor a setting, and offers to open it",
    async (code) => {
      fake.files.set(FILE, TEAM_FILE)
      fake.unreadable.set(FILE, code)
      fake.window.showErrorMessage.mockResolvedValueOnce("Open .pulse.json")
      const { command, openFile } = adding([...SAAS, "Test", SAVE])

      await command.run()

      expect(fake.window.showErrorMessage).toHaveBeenCalledWith(
        `Pulse adds nothing to .pulse.json. Reading it failed (${code}): check that you may read the file and that its folder is reachable, then try again.`,
        "Change the details",
        "Open .pulse.json",
      )
      expect(fake.log).toEqual([])
      expect(fake.files.get(FILE)).toBe(TEAM_FILE)
      expect(fake.user).toEqual(BEFORE)
      expect(openFile).toHaveBeenCalledWith(FILE)
    },
  )

  test("counts a file of the former name it can't read as there, and asks to rename it", async () => {
    fake.unreadable.set("/work/.pulse-cli.json", "NoPermissions")

    await adding([...SAAS, "Test", SAVE]).command.run()

    expect(fake.window.showErrorMessage.mock.calls[0]?.[0]).toContain(
      "This folder holds .pulse-cli.json: rename it to .pulse.json first",
    )
    expect(fake.log).toEqual([])
  })
})

describe("Add Engine trying again after a failed read", () => {
  beforeEach(() => {
    fake.window.showErrorMessage.mockResolvedValueOnce("Change the details")
  })

  test("drops the first attempt's environment when the details change to No setting", async () => {
    const answers = [...SAAS, "Test", SAVE, "Environment", "No setting", SAVE]

    await adding(answers, failingOnce()).command.run()

    expect(settingsWritten()).toEqual([
      'settings environments {"shop-prod":"production","saas-bru-2":"test"} global',
      'settings environments {"shop-prod":"production"} global',
    ])
    expect(fake.user).toEqual(BEFORE)
  })

  test("moves the environment to the new name when the details rename the engine", async () => {
    const answers = [...SAAS, "Production", SAVE, "Name", "saas", SAVE]

    await adding(answers, failingOnce()).command.run()

    expect(fake.user).toEqual({ ...BEFORE, saas: "production" })
    expect(Object.keys(profiles())).toEqual(["saas"])
  })

  test("changes the environment of the same name in place", async () => {
    const answers = [...SAAS, "Test", SAVE, "Environment", "Production", SAVE]

    await adding(answers, failingOnce()).command.run()

    expect(fake.user).toEqual({ ...BEFORE, "saas-bru-2": "production" })
  })

  test("writes no setting when neither attempt chose an environment", async () => {
    const answers = [...SAAS, "No setting", SAVE, "Client secret", "right-secret", SAVE]

    await adding(answers, failingOnce()).command.run()

    expect(settingsWritten()).toEqual([])
    expect(fake.user).toEqual(BEFORE)
  })
})

import type {
  Connection,
  EngineSignIn,
  EngineTarget,
  SignInOutcome,
  SignIns,
} from "@miragon/pulse-runtime-view/host-kit"
import { beforeEach, describe, expect, test, vi } from "vitest"
import type { ConnectionPicker } from "../../src/host/commands/connection-picker.js"
import type { ConnectionRegistry } from "../../src/host/connections/connection-registry.js"
import { LOCAL_TARGET, OAUTH_LOGIN } from "./support/local-target.js"

interface Cancel {
  onCancellationRequested(listener: () => void): void
}

const cancels: (() => void)[] = []

const window = vi.hoisted(() => ({
  showInformationMessage: vi.fn<(message: string) => Promise<undefined>>(),
  showErrorMessage: vi.fn<(message: string) => Promise<undefined>>(),
  withProgress: vi.fn(),
}))

vi.mock("vscode", () => ({ window, ProgressLocation: { Notification: 15 } }))

const { SignInCommand } = await import("../../src/host/commands/sign-in-command.js")
const { SignOutCommand } = await import("../../src/host/commands/sign-out-command.js")

const SSO: EngineTarget = {
  ...LOCAL_TARGET,
  name: "shop-sso",
  auth: { kind: "oauth2", login: OAUTH_LOGIN },
}
const CLUSTER_SSO: EngineTarget = {
  ...SSO,
  name: "c8-sso",
  engine: "c8",
  endpoint: "https://camunda.example.com/v2",
}
const SSO_CONNECTION = { target: SSO } as unknown as Connection
const CLUSTER_CONNECTION = { target: CLUSTER_SSO } as unknown as Connection
const LOCAL_CONNECTION = { target: LOCAL_TARGET } as unknown as Connection

function parts(
  outcome: SignInOutcome = { signedIn: "Signed in to shop-sso as demo." },
  connections: readonly Connection[] = [LOCAL_CONNECTION, SSO_CONNECTION],
) {
  const reload = vi.fn<ConnectionRegistry["reload"]>(() => Promise.resolve())
  const registry = { reload, all: () => connections } as unknown as ConnectionRegistry
  const pick = vi.fn<ConnectionPicker["pick"]>(() => Promise.resolve(SSO_CONNECTION))
  const signIn = vi.fn<EngineSignIn["signIn"]>(() => Promise.resolve(outcome))
  const signOut = vi.fn<SignIns["signOut"]>(() =>
    Promise.resolve("Signed out of shop-sso, and its login service ended the sign-in."),
  )
  const picker = { pick } as unknown as ConnectionPicker
  return {
    reload,
    pick,
    signIn,
    signOut,
    signInCommand: new SignInCommand(registry, { signIn } as unknown as EngineSignIn, picker),
    signOutCommand: new SignOutCommand(registry, { signOut } as unknown as SignIns, picker),
  }
}

beforeEach(() => {
  cancels.length = 0
  window.showInformationMessage.mockReset()
  window.showErrorMessage.mockReset()
  window.withProgress.mockImplementation(
    (_options: unknown, task: (progress: unknown, cancel: Cancel) => unknown) =>
      task(undefined, { onCancellationRequested: (listener) => cancels.push(listener) }),
  )
})

describe("Sign In", () => {
  test("signs in on the engine a person picks among those of a sign-in, then reloads", async () => {
    const { signInCommand, pick, signIn, reload } = parts()

    await signInCommand.run()

    expect(pick).toHaveBeenCalledExactlyOnceWith("Sign In", [SSO_CONNECTION])
    expect(signIn).toHaveBeenCalledExactlyOnceWith(SSO, expect.any(AbortSignal))
    expect(window.withProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Signing in to shop-sso in your browser",
        cancellable: true,
      }),
      expect.any(Function),
    )
    expect(reload).toHaveBeenCalledOnce()
    expect(window.showInformationMessage).toHaveBeenCalledWith("Signed in to shop-sso as demo.")
  })

  test("offers a cluster a person signs in to beside an engine of the Camunda 7 API", async () => {
    const { signInCommand, pick, signIn } = parts(undefined, [
      LOCAL_CONNECTION,
      SSO_CONNECTION,
      CLUSTER_CONNECTION,
    ])
    pick.mockResolvedValueOnce(CLUSTER_CONNECTION)

    await signInCommand.run()

    expect(pick).toHaveBeenCalledExactlyOnceWith("Sign In", [SSO_CONNECTION, CLUSTER_CONNECTION])
    expect(signIn).toHaveBeenCalledExactlyOnceWith(CLUSTER_SSO, expect.any(AbortSignal))
  })

  test("stops the sign-in when the person cancels the notification", async () => {
    const { signInCommand, signIn } = parts({ cancelled: true })

    await signInCommand.run({ connection: SSO_CONNECTION })
    cancels.forEach((cancel) => {
      cancel()
    })

    expect(signIn.mock.calls[0]?.[1].aborted).toBe(true)
    expect(window.showInformationMessage).not.toHaveBeenCalled()
    expect(window.showErrorMessage).not.toHaveBeenCalled()
  })

  test("says why the sign-in failed, and keeps the engines as they are", async () => {
    const { signInCommand, reload } = parts({ failed: "The login service denied the sign-in." })

    await signInCommand.run({ connection: SSO_CONNECTION })

    expect(window.showErrorMessage).toHaveBeenCalledWith("The login service denied the sign-in.")
    expect(reload).not.toHaveBeenCalled()
  })

  test("does nothing when the person picks no engine", async () => {
    const { signInCommand, pick, signIn } = parts()
    pick.mockResolvedValueOnce(undefined)

    await signInCommand.run()

    expect(signIn).not.toHaveBeenCalled()
  })
})

describe("Sign Out", () => {
  test("ends the sign-in of the engine a person picks, then reloads and says so", async () => {
    const { signOutCommand, pick, signOut, reload } = parts()

    await signOutCommand.run()

    expect(pick).toHaveBeenCalledExactlyOnceWith("Sign Out", [SSO_CONNECTION])
    expect(signOut).toHaveBeenCalledExactlyOnceWith(SSO)
    expect(reload).toHaveBeenCalledOnce()
    expect(window.showInformationMessage).toHaveBeenCalledWith(
      "Signed out of shop-sso, and its login service ended the sign-in.",
    )
  })

  test("does nothing when the person picks no engine", async () => {
    const { signOutCommand, pick, signOut } = parts()
    pick.mockResolvedValueOnce(undefined)

    await signOutCommand.run()

    expect(signOut).not.toHaveBeenCalled()
  })
})

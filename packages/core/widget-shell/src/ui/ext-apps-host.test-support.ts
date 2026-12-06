import { vi, type Mock } from "vitest"
import type { ViewRuntime } from "./view-runtime.js"

type HostState = ReturnType<ViewRuntime["getHost"]>

/** The stand-in runtime, its calls of the host spies a test reads and answers. */
export type FakeRuntime = ViewRuntime & {
  readonly callTool: Mock<ViewRuntime["callTool"]>
  readonly openLink: Mock<ViewRuntime["openLink"]>
  readonly setModelContextNode: Mock<ViewRuntime["setModelContextNode"]>
  readonly removeModelContextNode: Mock<ViewRuntime["removeModelContextNode"]>
}

/**
 * A stand-in for the view runtime under `ExtAppsViewHost`: the host's state as given, every call
 * of the host a spy (`callTool` answers an empty result unless the test answers it), each
 * capability the host lacks refused.
 */
export function fakeRuntime(host: Partial<HostState> = {}): FakeRuntime {
  const state: HostState = {
    hostContext: undefined,
    connected: true,
    displayMode: "inline",
    availableDisplayModes: ["inline"],
    messages: true,
    ...host,
  }
  return {
    connect: vi.fn<ViewRuntime["connect"]>(),
    subscribeTool: () => () => {},
    getTool: vi.fn<ViewRuntime["getTool"]>(),
    subscribeHost: () => () => {},
    getHost: () => state,
    callTool: vi.fn<ViewRuntime["callTool"]>(() => Promise.resolve({ content: [] })),
    sendFollowUp: vi.fn<ViewRuntime["sendFollowUp"]>(() =>
      Promise.reject(new Error("no message capability")),
    ),
    openLink: vi.fn<ViewRuntime["openLink"]>(() =>
      Promise.reject(new Error("no openLinks capability")),
    ),
    requestDisplayMode: vi.fn<ViewRuntime["requestDisplayMode"]>(() =>
      Promise.reject(new Error("not offered")),
    ),
    setModelContextNode: vi.fn<ViewRuntime["setModelContextNode"]>(),
    removeModelContextNode: vi.fn<ViewRuntime["removeModelContextNode"]>(),
    dispose: vi.fn<ViewRuntime["dispose"]>(),
  }
}

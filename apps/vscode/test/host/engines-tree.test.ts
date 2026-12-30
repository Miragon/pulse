import {
  BpmnProcessId,
  DefinitionId,
  RuntimeError,
  TenantId,
  type EngineInfo,
  type ProcessCommands,
  type ProcessRuntime,
  type RuntimeFailure,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { DiagramCache } from "@miragon/pulse-runtime-view/core"
import { ConnectionLive } from "./support/connection-live.js"
import { describe, expect, test, vi } from "vitest"
import { type Connection, TargetsProblem } from "@miragon/pulse-runtime-view/host-kit"
import { LOCAL_TARGET } from "./support/local-target.js"
import { EnginesTree, type EnginesTreeNode } from "../../src/host/explorer/engines-tree.js"
import { FakeRegistry } from "./support/fake-registry.js"
import {
  ThemeColor,
  ThemeIcon,
  TreeItemCollapsibleState,
  treeViews,
} from "./support/vscode-fake.js"

vi.mock("vscode", () => import("./support/vscode-fake.js"))

const ENGINE: EngineInfo = { product: "Operaton", version: "1.0.0" }

function engineAnswering(describe: () => Promise<EngineInfo>): ProcessRuntime {
  return new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), {
    describeEngine: describe,
  })
}

function connection(runtime: ProcessRuntime, commands?: ProcessCommands): Connection {
  return {
    target: { ...LOCAL_TARGET, name: "local-operaton" },
    badge: { name: "local-operaton", environment: "local", host: "localhost:8080" },
    runtime,
    diagrams: new DiagramCache(runtime),
    ...ConnectionLive.of(runtime),
    ...(commands === undefined ? {} : { commands }),
  }
}

function treeOf(registry: FakeRegistry) {
  const tree = new EnginesTree(registry.asRegistry())
  const view = treeViews.at(-1)!
  const changedNodes: EnginesTreeNode[] = []
  tree.onDidChangeTreeData((node) => {
    if (node !== undefined) {
      changedNodes.push(node)
    }
  })
  return { tree, view, changedNodes }
}

async function firstEngine(tree: EnginesTree): Promise<EnginesTreeNode> {
  const [engine] = await tree.getChildren()
  if (engine?.kind !== "engine") {
    throw new Error("expected an engine on top")
  }
  return engine
}

describe("the product name of an engine in the Engines tree", () => {
  test("appears on the node the tree shows once the engine has described itself", async () => {
    const registry = new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))])
    const { tree, changedNodes } = treeOf(registry)
    const engine = await firstEngine(tree)
    expect(tree.getTreeItem(engine).description).toBe("LOCAL · localhost:8080")

    await tree.getChildren(engine)

    await vi.waitFor(() => {
      expect(changedNodes).toHaveLength(1)
    })
    expect(changedNodes[0]).toBe(engine)
    expect(await firstEngine(tree)).toBe(engine)
    expect(tree.getTreeItem(engine).description).toBe("LOCAL · Operaton 1.0.0")
  })

  test("stays when Set Credentials or Refresh reload the connections", async () => {
    const registry = new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))])
    const { tree, changedNodes } = treeOf(registry)
    await tree.getChildren(await firstEngine(tree))
    await vi.waitFor(() => {
      expect(changedNodes).toHaveLength(1)
    })

    registry.reload([connection(engineAnswering(() => new Promise(() => undefined)))])
    const reloaded = await firstEngine(tree)

    expect(tree.getTreeItem(reloaded).description).toBe("LOCAL · Operaton 1.0.0")
  })

  test("refreshes the reloaded node when the answer arrives after a reload", async () => {
    let answer: (engine: EngineInfo) => void = () => undefined
    const slow = engineAnswering(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    const registry = new FakeRegistry([connection(slow)])
    const { tree, changedNodes } = treeOf(registry)
    await tree.getChildren(await firstEngine(tree))

    registry.reload([connection(slow)])
    const reloaded = await firstEngine(tree)
    answer(ENGINE)

    await vi.waitFor(() => {
      expect(changedNodes).toEqual([reloaded])
    })
    expect(changedNodes[0]).toBe(reloaded)
    expect(tree.getTreeItem(reloaded).description).toBe("LOCAL · Operaton 1.0.0")
  })
})

describe("the access of an engine in the Engines tree", () => {
  test.each([
    ["writable", {} as ProcessCommands],
    ["read-only", undefined],
  ])("says %s in tooltip and accessibility label, as the panel does", async (access, commands) => {
    const runtime = engineAnswering(() => Promise.resolve(ENGINE))
    const { tree } = treeOf(new FakeRegistry([connection(runtime, commands)]))

    const item = tree.getTreeItem(await firstEngine(tree))

    expect(item.tooltip).toBe(`local-operaton · http://localhost:8080/engine-rest · ${access}`)
    expect(item.accessibilityInformation?.label).toBe(
      `local-operaton, LOCAL · localhost:8080, ${access} engine`,
    )
  })
})

describe("a click on an engine in the Engines tree", () => {
  test("opens the overview of that engine and leaves expanding to the twistie", async () => {
    const runtime = engineAnswering(() => Promise.resolve(ENGINE))
    const { tree } = treeOf(new FakeRegistry([connection(runtime)]))

    const item = tree.getTreeItem(await firstEngine(tree))

    expect(item.command).toEqual({
      command: "pulse.openEngineOverview",
      title: "Open Engine Overview",
      arguments: ["local-operaton"],
    })
    expect(item.collapsibleState).toBe(TreeItemCollapsibleState.Expanded)
  })
})

describe("the Engines tree following the active panel", () => {
  const ORDER = BpmnProcessId("pulse-order")
  const SOUTH_LATEST = DefinitionId("pulse-order:south")
  const world = new FakeEngine(FakeWorld.seed().state)
  const IN_TENANTS = new PatchedRuntime(world, {
    describeEngine: () => Promise.resolve(ENGINE),
    listDefinitions: async () => {
      const order = (await world.listDefinitions()).find(
        ({ latest }) => latest.bpmnProcessId === ORDER,
      )!
      const ofTenant = (tenantId: TenantId | null, id: DefinitionId) => ({
        ...order,
        latest: { ...order.latest, tenantId, id },
      })
      return [
        ofTenant(TenantId("north"), DefinitionId("pulse-order:north")),
        ofTenant(TenantId("south"), SOUTH_LATEST),
        ofTenant(null, DefinitionId("pulse-order:none")),
      ]
    },
  })

  test("selects the process of an active definition panel below its engine", async () => {
    const { tree, view } = treeOf(
      new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))]),
    )

    await tree.reveal({ engineName: "local-operaton", bpmnProcessId: ORDER })

    const [revealed] = view.revealed
    const node = revealed?.element as EnginesTreeNode
    expect(node.kind === "definition" && node.node.bpmnProcessId).toBe(ORDER)
    expect(revealed?.options).toEqual({ select: true, focus: false })
    expect(tree.getParent(node)).toBe(await firstEngine(tree))
    expect(tree.getTreeItem(node).id).toBe("definition|local-operaton|pulse-order")
  })

  test("selects the very node it shows below the engine, so VS Code fetches nothing to find it", async () => {
    const { tree, view } = treeOf(
      new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))]),
    )
    const shown = await tree.getChildren(await firstEngine(tree))

    await tree.reveal({ engineName: "local-operaton", bpmnProcessId: ORDER })

    const order = shown.find(
      (node) => node.kind === "definition" && node.node.bpmnProcessId === ORDER,
    )
    expect(order).toBeDefined()
    expect(view.revealed.map(({ element }) => element)).toEqual([order])
    expect(view.revealed[0]?.element).toBe(order)
  })

  test.each([
    ["the tenant the panel names", { tenantId: TenantId("south") }, "south"],
    ["the tenant whose latest version it shows", { definitionId: SOUTH_LATEST }, "south"],
    ["no tenant, as the key alone reads", {}, undefined],
  ])("selects the row of %s", async (_case, named, tenant) => {
    const { tree, view } = treeOf(new FakeRegistry([connection(IN_TENANTS)]))

    await tree.reveal({ engineName: "local-operaton", bpmnProcessId: ORDER, ...named })

    const ids = view.revealed.map(({ element }) => tree.getTreeItem(element as EnginesTreeNode).id)
    expect(ids).toEqual([
      ["definition", "local-operaton", ORDER, ...(tenant === undefined ? [] : [tenant])].join("|"),
    ])
  })

  test.each([
    ["an older version whose tenant it cannot tell", { definitionId: DefinitionId("older") }],
    ["a tenant the engine lists no such process in", { tenantId: TenantId("west") }],
    ["the process without a tenant where only tenants have it", { tenantId: null }],
  ])("selects no row for %s", async (_case, named) => {
    const inTenants = new PatchedRuntime(IN_TENANTS, {
      listDefinitions: async () =>
        (await IN_TENANTS.listDefinitions()).filter(({ latest }) => latest.tenantId !== null),
    })
    const { tree, view } = treeOf(new FakeRegistry([connection(inTenants)]))

    await tree.reveal({ engineName: "local-operaton", bpmnProcessId: ORDER, ...named })

    expect(view.revealed).toEqual([])
  })

  test("selects the engine of an active engine overview", async () => {
    const { tree, view } = treeOf(
      new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))]),
    )

    await tree.reveal({ engineName: "local-operaton" })

    expect(view.revealed.map(({ element }) => element)).toEqual([await firstEngine(tree)])
  })

  test("leaves a hidden view and an unknown engine alone", async () => {
    const { tree, view } = treeOf(
      new FakeRegistry([connection(engineAnswering(() => Promise.resolve(ENGINE)))]),
    )

    await tree.reveal({ engineName: "elsewhere", bpmnProcessId: ORDER })
    view.visible = false
    await tree.reveal({ engineName: "local-operaton", bpmnProcessId: ORDER })

    expect(view.revealed).toEqual([])
  })
})

describe("the message below an engine in the Engines tree", () => {
  test("says nothing is deployed or the login may not see it, as the engine overview does", async () => {
    const text = "No process definitions deployed, or you may not have permission to see them."
    const runtime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), {
      describeEngine: () => Promise.resolve(ENGINE),
      listDefinitions: () => Promise.resolve([]),
    })
    const { tree } = treeOf(new FakeRegistry([connection(runtime)]))

    const children = await tree.getChildren(await firstEngine(tree))
    const item = tree.getTreeItem(children[0]!)

    expect(children).toEqual([{ kind: "message", text, detail: "", icon: "debug-disconnect" }])
    expect(item.label).toBe(text)
    expect(item.tooltip).toBe(text)
    expect(item.accessibilityInformation?.label).toBe(text)
  })

  test("shows a failed read as its problem, the detail as description and tooltip", async () => {
    const runtime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), {
      describeEngine: () => Promise.resolve(ENGINE),
      listDefinitions: () => Promise.reject(new RuntimeError("unreachable", "Connection refused.")),
    })
    const { tree } = treeOf(new FakeRegistry([connection(runtime)]))

    const [message] = await tree.getChildren(await firstEngine(tree))
    const item = tree.getTreeItem(message!)

    expect(item.label).toBe("Can't reach local-operaton.")
    expect(item.description).toBe("Connection refused.")
    expect(item.tooltip).toBe("Connection refused.")
  })
})

describe("a problem of a project file in the Engines tree", () => {
  test.each([
    [undefined, "error", "problemsErrorIcon.foreground", "Error"],
    ["warning", "warning", "problemsWarningIcon.foreground", "Warning"],
  ] as const)("shows a %s problem with its icon and words", (severity, icon, colour, words) => {
    const { tree } = treeOf(new FakeRegistry([]))
    const problem = new TargetsProblem("/work/engines.json", "what is wrong", severity)
    const item = tree.getTreeItem({ kind: "targetsProblem", problem })
    expect(item.iconPath).toEqual(new ThemeIcon(icon, new ThemeColor(colour)))
    expect(item.accessibilityInformation?.label).toBe(`${words}: /work/engines.json: what is wrong`)
  })
})

describe("an engine whose processes cannot be read in the Engines tree", () => {
  test.each([
    ["unauthorized", "key", "local-operaton rejected the credentials."],
    ["forbidden", "key", "local-operaton does not allow this request."],
    ["unreachable", "debug-disconnect", "Can't reach local-operaton."],
  ] as const)(
    "shows a %s read with the %s icon, never a cut cable for a refused login",
    async (failure: RuntimeFailure, icon, title) => {
      const runtime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), {
        describeEngine: () => Promise.resolve(ENGINE),
        listDefinitions: () => Promise.reject(new RuntimeError(failure, "boom")),
      })
      const { tree } = treeOf(new FakeRegistry([connection(runtime)]))

      const children = await tree.getChildren(await firstEngine(tree))
      const item = tree.getTreeItem(children[0]!)

      expect(item.label).toBe(title)
      expect(item.iconPath).toEqual(new ThemeIcon(icon))
    },
  )
})

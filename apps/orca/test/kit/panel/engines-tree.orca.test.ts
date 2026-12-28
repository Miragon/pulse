import { mount, type TestPanel } from "orca/testing"
import { afterEach, describe, expect, test } from "vitest"
import * as panel from "../../../src/panel/engines.js"
import {
  engineList,
  NO_CLI_CONFIG,
  panelHost,
  sent,
  SHOP_DEV,
  SHOP_TEST,
  SIGN_IN_PROBLEM,
  TWO_TENANTS,
} from "./panel-host.js"

const TREE = { role: "tree" }
let view: TestPanel | undefined

async function mounted(host = panelHost()): Promise<TestPanel> {
  view = await mount(panel, { host })
  return view
}

function expectClean(panelView: TestPanel): void {
  expect(panelView.errors).toEqual([])
  expect(panelView.warnings).toEqual([])
  expect(panelView.refusals).toEqual([])
}

afterEach(async () => {
  await view?.unmount()
  view = undefined
})

describe("the engines tree", () => {
  test("lists each engine with its definitions, the active one expanded", async () => {
    const shown = await mounted(panelHost({ "engines.list": engineList([SHOP_DEV, SHOP_TEST]) }))

    expect(shown.summary()).toContain('Tree "Engines": 2 top-level item(s)')
    expect(shown.find(TREE)?.text).toBe(
      "shop-dev (active) shop-test Order fulfillment Invoice No process definitions deployed, or you may not have permission to see them.",
    )
    expect(shown.expandedOf(TREE)).toEqual(["engine|shop-dev"])
    expect(shown.find({ type: "Text", text: "shop/.pulse.json" })).not.toBeNull()
    expectClean(shown)
  })

  test("shows an engine's problem as its only child", async () => {
    const shown = await mounted(
      panelHost({
        "engines.list": engineList([{ ...SHOP_TEST, active: true, problem: SIGN_IN_PROBLEM }]),
      }),
    )

    expect(shown.find(TREE)?.text).toBe("shop-test (active) Sign in to shop-test.")
    expectClean(shown)
  })

  test("says when an engine shows no process definitions, which a missing permission explains too", async () => {
    const shown = await mounted(
      panelHost({ "engines.list": engineList([{ ...SHOP_DEV, definitions: [] }]) }),
    )

    expect(shown.find(TREE)?.text).toBe(
      "shop-dev (active) No process definitions deployed, or you may not have permission to see them.",
    )
  })

  test("shows the empty state and the default engine without engines", async () => {
    const shown = await mounted(panelHost({ "engines.list": engineList([], { projectFile: "" }) }))

    expect(shown.find(TREE)).toBeNull()
    expect(shown.summary().join("\n")).toContain("No engines")
    expect(shown.find({ type: "Text", text: "Default engine on localhost" })).not.toBeNull()
    expect(shown.find({ label: /^Go to a process instance/ })).toBeNull()
    expectClean(shown)
  })

  test("shows a refused profile and an unreadable file as a danger callout each", async () => {
    const problems = [
      { text: "/work/shop/.pulse.json: profile prod needs a url", tone: "danger" },
      { text: "/work/other/.pulse.json: Pulse can't read this file", tone: "danger" },
    ] as const
    const shown = await mounted(panelHost({ "engines.list": engineList([SHOP_DEV], { problems }) }))

    expect(shown.summary()).toEqual(
      expect.arrayContaining(problems.map((problem) => `Callout danger "${problem.text}"`)),
    )
    expectClean(shown)
  })

  test("shows a note of the project file as a warning callout, beside a refused profile", async () => {
    const note = ".pulse.json: defaultProfile names no profile of this file."
    const refused = '.pulse.json: profile "prod": url is missing.'
    const problems = [
      { text: note, tone: "warning" },
      { text: refused, tone: "danger" },
    ] as const
    const shown = await mounted(panelHost({ "engines.list": engineList([SHOP_DEV], { problems }) }))

    const summary = shown.summary()
    expect(summary).toEqual(
      expect.arrayContaining([
        `Callout warning ${JSON.stringify(note)}`,
        `Callout danger ${JSON.stringify(refused)}`,
      ]),
    )
    expect(summary).not.toContain(`Callout danger ${JSON.stringify(note)}`)
    expectClean(shown)
  })

  test("reloads the engines when the worker says they changed", async () => {
    let engines = [SHOP_DEV]
    const shown = await mounted(panelHost({ "engines.list": () => engineList(engines) }))
    engines = [SHOP_DEV, SHOP_TEST]

    await shown.post("engines.changed", { reason: "reload" })

    expect(shown.summary()).toContain('Tree "Engines": 2 top-level item(s)')
  })

  test("selects the key the worker focuses", async () => {
    const shown = await mounted()

    await shown.post("engines.focus", { key: "definition|shop-dev|order" })

    expect(shown.valueOf(TREE)).toBe("definition|shop-dev|order")
  })

  test("selects a process of a tenant, also for a view that names no tenant", async () => {
    const shown = await mounted(panelHost({ "engines.list": engineList([TWO_TENANTS]) }))

    await shown.post("engines.focus", { key: "definition|shop-dev|order|south" })
    expect(shown.valueOf(TREE)).toBe("definition|shop-dev|order|south")
    await shown.post("engines.focus", { key: "definition|shop-dev|order" })

    expect(shown.valueOf(TREE)).toBe("definition|shop-dev|order|north")
  })
})

describe("the engines tree's actions", () => {
  test("opens the engine overview on an engine", async () => {
    const host = panelHost({ "views.open": { path: "/work/shop/.pulse/shop-dev.pulse-view" } })
    const shown = await mounted(host)

    await shown.activateItem(TREE, "engine|shop-dev")

    expect(sent(host, "views.open")).toEqual([{ engine: "shop-dev", view: "engine" }])
    expectClean(shown)
  })

  test("opens the definition view on a definition", async () => {
    const host = panelHost({ "views.open": { path: "/work/shop/.pulse/order.pulse-view" } })
    const shown = await mounted(host)

    await shown.activateItem(TREE, "definition|shop-dev|order")

    expect(sent(host, "views.open")).toEqual([
      { engine: "shop-dev", view: "definition", bpmnProcessId: "order" },
    ])
  })

  test("opens the process of the tenant whose row is opened", async () => {
    const host = panelHost({
      "engines.list": engineList([TWO_TENANTS]),
      "views.open": { path: "/work/shop/.pulse/order.pulse-view" },
    })
    const shown = await mounted(host)

    await shown.activateItem(TREE, "definition|shop-dev|order|north")
    await shown.activateItem(TREE, "definition|shop-dev|order|south")

    expect(sent(host, "views.open")).toEqual([
      { engine: "shop-dev", view: "definition", bpmnProcessId: "order", tenantId: "north" },
      { engine: "shop-dev", view: "definition", bpmnProcessId: "order", tenantId: "south" },
    ])
    expectClean(shown)
  })

  test("switches the active engine from the select", async () => {
    const host = panelHost({
      "engines.list": engineList([SHOP_DEV, SHOP_TEST]),
      "engines.activate": { ok: true },
    })
    const shown = await mounted(host)

    expect(shown.valueOf({ label: "Active engine" })).toBe("shop-dev")
    await shown.select({ label: "Active engine" }, "shop-test")

    expect(sent(host, "engines.activate")).toEqual([{ engine: "shop-test" }])
    expectClean(shown)
  })

  test("offers no engine select for a single engine", async () => {
    const shown = await mounted()

    expect(shown.find({ label: "Active engine" })).toBeNull()
  })

  test("refreshes the engines and the files from the toolbar", async () => {
    const host = panelHost()
    const shown = await mounted(host)

    await shown.press({ label: "Refresh" })

    expect(sent(host, "engines.list")).toHaveLength(2)
    expect(sent(host, "boards.list")).toHaveLength(2)
    expect(sent(host, "models.list")).toHaveLength(2)
  })

  test("asks the worker to configure the engines from the toolbar", async () => {
    const host = panelHost({ "engines.configure": { path: "/work/shop/.pulse.json" } })
    const shown = await mounted(host)

    await shown.press({ label: "Configure engines" })

    expect(sent(host, "engines.configure")).toEqual([undefined])
    expectClean(shown)
  })

  test("shows the CLI config's path and opens it where a workspace holds it", async () => {
    const userConfig = {
      path: "/work/dotfiles/pulse-cli/config.json",
      named: false,
      present: true,
      openable: true,
    }
    const host = panelHost({
      "engines.list": engineList([SHOP_DEV], { projectFile: "", userConfig }),
      "engines.openUserConfig": { opened: true },
    })
    const shown = await mounted(host)

    expect(shown.find({ type: "Text", text: `CLI config: ${userConfig.path}` })).not.toBeNull()
    expect(shown.find({ type: "Text", text: "No project file" })).not.toBeNull()
    await shown.press({ label: "Open your CLI config" })

    expect(sent(host, "engines.openUserConfig")).toEqual([undefined])
    expectClean(shown)
  })

  test("names the file PULSE_CLI_CONFIG names as the engines' only source", async () => {
    const userConfig = { ...NO_CLI_CONFIG, path: "/ci/pulse.json", named: true }
    const shown = await mounted(
      panelHost({ "engines.list": engineList([], { projectFile: "", userConfig }) }),
    )

    expect(shown.find({ type: "Text", text: "CLI config from PULSE_CLI_CONFIG" })).not.toBeNull()
    expect(shown.find({ type: "Text", text: "No CLI config at /ci/pulse.json" })).not.toBeNull()
    expect(shown.find({ type: "Text", text: "Default engine on localhost" })).toBeNull()
    expectClean(shown)
  })

  test("names where a CLI config would be read and offers no button outside a workspace", async () => {
    const present = { ...NO_CLI_CONFIG, present: true }
    const missing = await mounted()

    expect(
      missing.find({ type: "Text", text: `No CLI config at ${NO_CLI_CONFIG.path}` }),
    ).not.toBeNull()
    expect(missing.find({ label: "Open your CLI config" })).toBeNull()
    await missing.unmount()

    const outside = await mounted(
      panelHost({ "engines.list": engineList([SHOP_DEV], { userConfig: present }) }),
    )

    expect(outside.find({ type: "Text", text: `CLI config: ${present.path}` })).not.toBeNull()
    expect(outside.find({ label: "Open your CLI config" })).toBeNull()
    expectClean(outside)
  })
})

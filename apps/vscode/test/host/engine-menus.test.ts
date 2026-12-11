import { readFileSync } from "node:fs"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { DiagramCache } from "@miragon/pulse-runtime-view/core"
import type { Connection, EngineTarget } from "@miragon/pulse-runtime-view/host-kit"
import { describe, expect, test, vi } from "vitest"
import { EnginesTree } from "../../src/host/explorer/engines-tree.js"
import { ConnectionLive } from "./support/connection-live.js"
import { FakeRegistry } from "./support/fake-registry.js"
import { LOCAL_TARGET, OAUTH_LOGIN } from "./support/local-target.js"

vi.mock("vscode", () => import("./support/vscode-fake.js"))

interface MenuEntry {
  readonly command: string
  readonly when: string
}

const MANIFEST = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as { readonly contributes: { readonly menus: Readonly<Record<string, readonly MenuEntry[]>> } }

const SSO: EngineTarget = {
  ...LOCAL_TARGET,
  name: "shop-sso",
  endpoint: "https://shop.example.com/engine-rest",
  auth: { kind: "oauth2", login: OAUTH_LOGIN },
}

function connection(target: EngineTarget): Connection {
  const runtime = new FakeEngine(FakeWorld.seed().state)
  return {
    target,
    badge: { name: target.name, environment: "local", host: "localhost:8080" },
    runtime,
    diagrams: new DiagramCache(runtime),
    ...ConnectionLive.of(runtime),
  }
}

function shows(when: string, viewItem: string): boolean {
  const clause = /viewItem (==|=~) (\S+)/.exec(when)
  if (clause === null) {
    throw new Error(`no viewItem in ${when}`)
  }
  const [, operator, value = ""] = clause
  return operator === "==" ? value === viewItem : new RegExp(value.slice(1, -1)).test(viewItem)
}

async function menuOf(target: EngineTarget): Promise<string[]> {
  const tree = new EnginesTree(new FakeRegistry([connection(target)]).asRegistry())
  const [engine] = await tree.getChildren()
  if (engine === undefined) {
    throw new Error("expected an engine")
  }
  const viewItem = String(tree.getTreeItem(engine).contextValue)
  return (MANIFEST.contributes.menus["view/item/context"] ?? [])
    .filter((entry) => entry.when.includes("view == pulse.engines"))
    .filter((entry) => shows(entry.when, viewItem))
    .map((entry) => entry.command)
}

describe("the menu of an engine in the Engines tree", () => {
  test("offers Sign Out on an engine a person signs in to, beside Set Credentials", async () => {
    expect(await menuOf(SSO)).toEqual(["pulse.setCredentials", "pulse.signOut"])
  })

  test("offers no Sign Out on an engine without a person's sign-in", async () => {
    expect(await menuOf(LOCAL_TARGET)).toEqual(["pulse.setCredentials"])
    expect(await menuOf({ ...LOCAL_TARGET, auth: { kind: "basic" } })).toEqual([
      "pulse.setCredentials",
    ])
  })
})

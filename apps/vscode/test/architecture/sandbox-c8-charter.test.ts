import { describe, expect, test } from "vitest"
import {
  BUSINESS_KEY,
  type Catalogue,
  type Cluster,
  type Clusters,
  type Counts,
  type PlannedStart,
  matchesIn,
  read,
  SANDBOX,
  type Scenario,
  script,
} from "./support/sandbox-c8.js"

type Cite = readonly ["all" | "first", string] | readonly ["span", string, string]

const CATALOGUE = "sandbox-c8/scenarios.mjs"

type CharterKeys = Readonly<
  Record<string, { readonly first: string; readonly last: string } | undefined>
>

const CITES: Readonly<Record<string, readonly Cite[]>> = {
  "6": [["all", "expiredCard"]],
  "7": [["all", "feelScript"]],
  "8": [["all", "undecided"]],
  "9": [["all", "calledIncident"]],
  "10": [["first", "calledIncident"]],
  "11": [["all", "retrying"]],
  "12": [["all", "variables"]],
  "13": [
    ["all", "returnLabel"],
    ["all", "awaitParcel"],
    ["all", "inspection"],
  ],
  "16": [
    ["span", "rejected", "cancelled"],
    ["first", "cancelled"],
  ],
  "22": [["first", "shipping"]],
  "23": [["first", "variables"]],
  "24": [["first", "expiredCard"]],
  "25": [["first", "expiredCard"]],
  "26": [
    ["first", "calledIncident"],
    ["first", "olderVersion"],
  ],
}

function charterKeys(starts: readonly PlannedStart[]): CharterKeys {
  const keys: Record<string, { first: string; last: string }> = {}
  for (const { scenario, businessId = "" } of starts) {
    if (scenario.charter !== undefined) {
      keys[scenario.charter] = {
        first: keys[scenario.charter]?.first ?? businessId,
        last: businessId,
      }
    }
  }
  return keys
}

function citedKeys([kind, tag, to = tag]: Cite, keys: CharterKeys): string[] {
  const from = keys[tag]
  const until = keys[to]
  if (from === undefined || until === undefined) {
    return [`no scenario tagged ${tag} or ${to}`]
  }
  if (kind === "first" || from.first === until.last) {
    return [from.first]
  }
  return [from.first, until.last]
}

function charterRows(readme: string): (readonly [string, string])[] {
  return [...readme.matchAll(/^\| (\d+) +\|.*$/gm)].map((match) => [match[1] ?? "", match[0]])
}

function distinctKeysIn(text: string): string[] {
  return [...new Set(matchesIn([text], BUSINESS_KEY))]
}

function driftedRows(readme: string, keys: CharterKeys): string[] {
  return charterRows(readme)
    .filter(([row, text]) => {
      const cited = (CITES[row] ?? []).flatMap((cite) => citedKeys(cite, keys))
      return distinctKeysIn(text).join(" ") !== cited.join(" ")
    })
    .map(([row]) => row)
}

function clusterCells(readme: string, name: string): string[] {
  const row = new RegExp(`^\\| \`${name}\` .*$`, "m").exec(readme)?.[0] ?? ""
  return row
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim())
}

function countsCell({ running, ended, incidents }: Counts): string {
  return `${running} running · ${incidents} open incident${incidents === 1 ? "" : "s"} · ${ended} ended`
}

function driftedClusters(
  readme: string,
  clusters: readonly Cluster[],
  plannedCounts: Catalogue["plannedCounts"],
): string[] {
  return clusters
    .filter(
      ({ name, scenarios }) =>
        clusterCells(readme, name).at(-1) !== countsCell(plannedCounts(scenarios)),
    )
    .map(({ name }) => name)
}

function grown(scenarios: readonly Scenario[]): Scenario[] {
  return scenarios.map((scenario, index) =>
    index === 0 ? { ...scenario, count: scenario.count + 1 } : scenario,
  )
}

async function shopDevKeys(
  change: (scenarios: readonly Scenario[]) => readonly Scenario[] = (scenarios) => scenarios,
): Promise<CharterKeys> {
  const { SHOP_DEV_SCENARIOS, plannedStarts } = await script<Catalogue>(CATALOGUE)
  return charterKeys(plannedStarts(change(SHOP_DEV_SCENARIOS)))
}

describe("the Camunda 8 sandbox's charter", () => {
  const readme = read(SANDBOX, "README.md")

  test("names in each row the business keys of the scenarios the row describes", async () => {
    expect(charterRows(readme).map(([row]) => row)).toEqual(
      Array.from({ length: 28 }, (_, index) => String(index + 1)),
    )
    expect(driftedRows(readme, await shopDevKeys())).toEqual([])
  })

  test("names business keys in its rows only, and every tagged scenario in one", async () => {
    const cited = Object.values(CITES).flatMap((cites) => cites.flatMap(([, ...tags]) => tags))

    expect(matchesIn([readme], BUSINESS_KEY)).toEqual(
      charterRows(readme).flatMap(([, text]) => matchesIn([text], BUSINESS_KEY)),
    )
    expect(new Set(cited)).toEqual(new Set(Object.keys(await shopDevKeys())))
  })

  test("counts on each cluster what the catalogue starts, ends and fails", async () => {
    const { plannedCounts } = await script<Catalogue>(CATALOGUE)
    const { SANDBOX_CLUSTERS } = await script<Clusters>("sandbox-c8/clusters.mjs")

    expect(driftedClusters(readme, SANDBOX_CLUSTERS, plannedCounts)).toEqual([])
    for (const { name, container } of SANDBOX_CLUSTERS) {
      expect(clusterCells(readme, name)[1], name).toContain(`:${container.ports.rest}`)
    }
  })
})

describe("the Camunda 8 sandbox's charter checks", () => {
  const readme = read(SANDBOX, "README.md")

  test("bite on a row moved to other keys the seed starts", async () => {
    const planted = readme.replace("`ORD-10129` … `ORD-10132`", "`ORD-10125` … `ORD-10128`")

    expect(planted).not.toBe(readme)
    expect(driftedRows(planted, await shopDevKeys())).toEqual(["6"])
  })

  test("bite on a scenario that grows and moves every order's key after it", async () => {
    expect(driftedRows(readme, await shopDevKeys(grown))).toEqual(
      Object.keys(CITES).filter((row) => row !== "13"),
    )
  })

  test("bite on a cluster row whose counts the catalogue does not plan", async () => {
    const { plannedCounts } = await script<Catalogue>(CATALOGUE)
    const { SANDBOX_CLUSTERS } = await script<Clusters>("sandbox-c8/clusters.mjs")
    const planted = readme.replace(
      "174 running · 12 open incidents · 25 ended",
      "170 running · 12 open incidents · 29 ended",
    )

    expect(planted).not.toBe(readme)
    expect(driftedClusters(planted, SANDBOX_CLUSTERS, plannedCounts)).toEqual(["shop-dev"])
  })
})

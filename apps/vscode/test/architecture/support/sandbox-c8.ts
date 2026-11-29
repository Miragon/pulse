import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { APP_ROOT } from "./files.js"

export interface Scenario {
  readonly count: number
  readonly charter?: string
}

export interface Counts {
  readonly running: number
  readonly ended: number
  readonly incidents: number
}

export interface PlannedStart {
  readonly scenario: Scenario
  readonly businessId: string | undefined
}

export interface Cluster {
  readonly name: string
  readonly container: { readonly ports: { readonly rest: number; readonly monitoring: number } }
  readonly deployments: readonly (readonly [string, string])[]
  readonly scenarios: readonly Scenario[]
}

export interface Clusters {
  readonly SANDBOX_CLUSTERS: readonly Cluster[]
  readonly originOf: (cluster: Cluster) => string
}

export interface Catalogue {
  readonly SHOP_DEV_SCENARIOS: readonly Scenario[]
  readonly plannedStarts: (scenarios: readonly Scenario[]) => readonly PlannedStart[]
  readonly plannedCounts: (scenarios: readonly Scenario[]) => Counts
}

export const SANDBOX = join(APP_ROOT, "sandbox-c8")
export const BUSINESS_KEY = /\b(?:ORD|RET)-\d+\b/g

export function read(directory: string, path: string): string {
  return readFileSync(join(directory, path), "utf8")
}

export function filesIn(directory: string, pattern: string): string[] {
  return globSync(pattern, { cwd: directory }).sort()
}

export async function moduleOf<Module>(specifier: string): Promise<Module> {
  return (await import(specifier)) as Module
}

export function script<Module>(path: string): Promise<Module> {
  return moduleOf<Module>(pathToFileURL(join(APP_ROOT, "scripts", path)).href)
}

export function matchesIn(texts: readonly string[], pattern: RegExp): string[] {
  return texts.flatMap((text) => [...text.matchAll(pattern)].map((match) => match[1] ?? match[0]))
}

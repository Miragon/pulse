/**
 * What `pulse status` prints of the live cluster, held to what it prints over c8-core's recording
 * of the same world (`C8_STATUS_ENGINE`'s `cliStatus` and `cliStatusByKey`, read on 8.10.9 with H2).
 * A run differs from the recording in what the cluster and the clock give anew, and in that alone:
 * the engine's url (its port), version (the leg's image) and latency, and each incident group's
 * first and last time and its instances' keys. {@link runProblems} checks those against the run (the
 * url and the version exactly, the latency a whole number of milliseconds, each time within the run,
 * the first no later than the last, each key a key); {@link formOf} then puts a mark in their place,
 * on both sides, and keeps every other value as printed, the number of keys in a group too. So a
 * count, a lower bound, a `null`, a group, its message or root cause, a finding, an unread key or a
 * cut that differs still fails.
 */

interface Group {
  readonly processDefinitionKey: string
  readonly activityId: string
  readonly firstAt: string
  readonly lastAt: string
  readonly processInstanceIds: readonly string[]
}

interface Printed {
  readonly engine: { readonly url: string; readonly version: string; readonly latencyMs: number }
  readonly incidents: readonly Group[]
}

/** What the run knows of itself: the cluster's REST root and version, when it seeded and read. */
export interface StatusRun {
  readonly url: string
  readonly version: string
  /** Before the world's seed started (ms since the epoch). */
  readonly since: number
  /** After the status was read. */
  readonly until: number
}

const MARK = { url: "<url>", version: "<version>", latency: "<ms>", time: "<time>", key: "<key>" }
const KEY = /^\d+$/

function groupProblems(group: Group, run: StatusRun): string[] {
  const at = `the group at ${group.processDefinitionKey}/${group.activityId}`
  const [first = NaN, last = NaN] = [group.firstAt, group.lastAt].map((time) => Date.parse(time))
  const within = [first, last].every((time) => time >= run.since && time <= run.until)
  const notKeys = group.processInstanceIds.filter((key) => !KEY.test(key))
  return [
    ...(within ? [] : [`${at}: ${group.firstAt} to ${group.lastAt} lies outside the run`]),
    ...(first <= last ? [] : [`${at}: its first time ${group.firstAt} follows its last`]),
    ...(notKeys.length === 0 ? [] : [`${at}: ${notKeys.join(", ")} are no keys`]),
  ]
}

/** Where the values a run gives anew are not what the run gave: none on a sound run. */
export function runProblems(printed: unknown, run: StatusRun): string[] {
  const { engine, incidents } = printed as Printed
  return [
    ...(engine.url === run.url ? [] : [`engine.url is ${engine.url}, not ${run.url}`]),
    ...(engine.version === run.version ? [] : [`engine.version is ${engine.version}`]),
    ...(Number.isInteger(engine.latencyMs) && engine.latencyMs >= 0
      ? []
      : [`engine.latencyMs is ${String(engine.latencyMs)}`]),
    ...incidents.flatMap((group) => groupProblems(group, run)),
  ]
}

/** `printed` with a mark for each value a run gives anew, every other value as it stands. */
export function formOf(printed: unknown): unknown {
  const { engine, incidents, ...rest } = printed as Printed
  return {
    ...rest,
    engine: { ...engine, url: MARK.url, version: MARK.version, latencyMs: MARK.latency },
    incidents: incidents.map((group) => ({
      ...group,
      firstAt: MARK.time,
      lastAt: MARK.time,
      processInstanceIds: group.processInstanceIds.map(() => MARK.key),
    })),
  }
}

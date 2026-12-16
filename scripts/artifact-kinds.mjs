// @ts-check

/**
 * Which output goldens a recorded answer of a Claude artifact is held to (scripts/artifact-tools.mjs,
 * scripts/artifact-shapes.mjs): its tool's, or its kind's where an argument decides the form
 * (KIND_GOLDENS), held by scripts/artifact-kinds.test.mjs.
 */

/** The server's output goldens, recorded in another world, so an answer is held to their shape. */
export const OUTPUT_GOLDENS = "apps/mcp-server/test/__golden__/outputs"
/**
 * The tools whose answer's form follows an argument: each value's output goldens, each by its
 * name after the tool's (`<tool>-<name>`; the value `bare` under the tool's own name, a value
 * without goldens of its own under `<tool>-<value>`), so a page's list is held to the lists'
 * golden, never to the process screen's. A value whose answers take more than one shape names each
 * golden, and their shapes join: one version's instance list names its version, the whole engine's
 * each row's (#767); the whole engine's incident list holds the processes beside its rows, one
 * version's names its version and holds none, a process's narrowed by its filters names its
 * process and holds none (#841 M5); an instance screen on Camunda 7 and on a cluster, each with the
 * keys its engine reads (#841 U5); a task list's scope by what it narrows to, the whole engine, a
 * process or a version at an element, or an instance, and a cluster's whole list with what a
 * Camunda 7 list's goldens lack, its count's lower bound, its part and a row's due and follow-up
 * dates (#841 U6); a cause list's, the whole Camunda 7 engine's with what it leaves unread, a
 * cause's with its count at its element and its rows, and a cluster's (#671 S5). Each list kind
 * has a golden in a named tenant too (`<kind>-tenant`, #941): a process's list in its tenant, whose
 * scope, process and each row's version name that tenant, as no golden of an engine without
 * tenants does, and an instance list by a process's key holds the process it names.
 */
/** @type {Record<string, { argument: string, bare: string, goldens: Record<string, string[]> }>} */
const KIND_GOLDENS = {
  engine_get_screen: {
    argument: "screen",
    bare: "process",
    goldens: {
      instances: ["instances", "instances-engine", "instances-tenant"],
      find: ["find", "find-tenant"],
      incidents: ["incidents", "incidents-version", "incidents-filtered", "incidents-tenant"],
      jobs: ["jobs", "jobs-process", "jobs-version", "jobs-tenant"],
      tasks: [
        "tasks",
        "tasks-process",
        "tasks-version",
        "tasks-instance",
        "tasks-c8",
        "tasks-tenant",
      ],
      instance: ["instance", "instance-c8"],
      causes: ["causes", "causes-cause", "causes-c8", "causes-tenant"],
    },
  },
}

/**
 * The output goldens a recorded call of `tool` with `args` is held to: its kind's, else its tool's
 * (a call without its kind too, which its input schema refuses).
 */
export function goldenNamesOf(tool, args) {
  const kinds = KIND_GOLDENS[tool]
  const kind = kinds === undefined ? undefined : args?.[kinds.argument]
  if (kind === undefined || kind === kinds?.bare) return [tool]
  return (kinds.goldens[kind] ?? [kind]).map((name) => `${tool}-${name}`)
}

/** Each golden KIND_GOLDENS names that `goldens` (repoSide's) lacks, as a finding. */
export function kindGoldenFindings(goldens) {
  return Object.entries(KIND_GOLDENS)
    .flatMap(([tool, kinds]) =>
      Object.values(kinds.goldens)
        .flat()
        .map((name) => `${tool}-${name}`),
    )
    .filter((name) => !goldens.has(name))
    .map((name) => `KIND_GOLDENS names ${name}, which ${OUTPUT_GOLDENS} lacks`)
}

/**
 * Which engine suites a run starts: `PULSE_CLI_IT_ENGINES`, a comma separated subset of
 * {@link SUITE_ENGINES}, every one when unset or empty. The Camunda 7 engines' suites start their
 * engine (support/engines.ts), the cluster suite a Camunda 8 cluster (camunda8.it.test.ts). An
 * unknown name fails loudly, so a typo never passes as a skipped run.
 */

export const SUITE_ENGINES = ["operaton", "cibseven", "camunda8"] as const
export type SuiteEngine = (typeof SUITE_ENGINES)[number]

const ENGINES_ENV = "PULSE_CLI_IT_ENGINES"

function isSuiteEngine(value: string): value is SuiteEngine {
  return SUITE_ENGINES.some((name) => name === value)
}

/** The engines `PULSE_CLI_IT_ENGINES` selects (all when unset or empty). */
function selectedEngines(env: NodeJS.ProcessEnv): readonly SuiteEngine[] {
  const raw = env[ENGINES_ENV]?.trim() ?? ""
  if (raw === "") return SUITE_ENGINES
  const names = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "")
  const unknown = names.filter((entry) => !isSuiteEngine(entry))
  if (unknown.length > 0) {
    throw new Error(
      `${ENGINES_ENV} contains unknown engine(s) ${unknown.join(", ")}; ` +
        `expected a comma separated subset of ${SUITE_ENGINES.join(", ")}`,
    )
  }
  return names.filter(isSuiteEngine)
}

export function isSelected(name: SuiteEngine, env: NodeJS.ProcessEnv = process.env): boolean {
  return selectedEngines(env).includes(name)
}

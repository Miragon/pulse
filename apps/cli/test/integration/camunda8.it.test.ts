/**
 * The built CLI on a live Camunda 8 cluster (#841, slice L5): `camunda/camunda` in Testcontainers
 * on the C8 adapter's stack with H2 (camunda8/cluster.ts: `PULSE_ENGINE_IMAGE` names the image,
 * `PULSE_C8_SECURITY` the security), seeded with the kit's world through c8-core's `C8WorldSeed` and
 * the Zeebe diagrams of c8-core's world/, as the MCP server's Camunda 8 suite and the recording of
 * c8-core's status engine seed it. Once the cluster exported the world's jobs without retries and
 * open user tasks that the recording counts, camunda8/reads.ts runs `pulse ping`, `pulse status`
 * and `pulse inspect` held to the recordings, `pulse wait` and a refused command, signed in as the
 * reader of the leg. With OIDC a person, alice, first logs in with `pulse auth login` (camunda8/person.ts), so the reads run as
 * her too, and then her session renews and ends.
 *
 * It runs where `PULSE_CLI_IT_ENGINES` selects `camunda8` (support/selection.ts), one cluster per
 * run; CI's Camunda 8 legs run it without security and with Basic on a pull request and with OIDC
 * nightly, on 8.9 and 8.10 (.github/workflows/engines-camunda8.yml, the leg's `cli` and `cliLogin`).
 */

import { readFileSync } from "node:fs"
import { realpath, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect } from "vitest"
import { C8_STATUS_ENGINE, C8WorldSeed, type C8SeedEngine } from "@miragon/pulse-c8-core/testing"
import {
  WORLD_DEPLOYMENTS,
  WORLD_INSTANCES,
  WORLD_LOCAL_VARIABLE,
} from "@miragon/pulse-engine-core/testing"
import {
  c8Leg,
  clientToken,
  type RunningC8Cluster,
  seedEngineOf,
  startC8Cluster,
} from "./camunda8/cluster.js"
import { registerPersonLogin, registerPersonSession } from "./camunda8/person.js"
import { registerClusterReads } from "./camunda8/reads.js"
import {
  cliLoginsOf,
  type ClusterSuite,
  RUN_TIMEOUT_MS,
  secretsShownIn,
  signInProfilesOf,
} from "./camunda8/suite.js"
import { type Tripwire, tripwireBefore } from "./camunda8/tripwire.js"
import { assertCliBuilt, bindCli, bindStartCli, type Cli } from "./support/cli.js"
import { required } from "./support/expect.js"
import { killRunningLogins } from "./support/login.js"
import { SecretLedger } from "./support/secrets.js"
import { isSelected } from "./support/selection.js"
import { makeTempDir, removeTempDir } from "./support/temp.js"
import { tokenDirectory } from "./support/token-cache.js"

const leg = isSelected("camunda8") ? c8Leg() : undefined
/** Keycloak with OIDC, then the cluster, each within 240 s, the seed and its export. */
const START_TIMEOUT_MS = 600_000
const EXPORTED_WITHIN_MS = 120_000

interface Recorded {
  readonly definitions: readonly { readonly failedJobs: number | null }[]
  readonly tasks: { readonly open: number }
}
/** What the recording counts that the world's seed waits for none of: jobs and open user tasks. */
const recorded = C8_STATUS_ENGINE.expected.cliStatus as Recorded
const WITHOUT_RETRIES = recorded.definitions.reduce((sum, row) => sum + (row.failedJobs ?? 0), 0)
/** c8-core's open jobs without retries (decision 3 of #841), and the open user tasks. */
const JOBS_FILTER = {
  endTime: { $exists: false },
  state: { $neq: "ERROR_THROWN" },
  retries: { $lte: 0 },
}
const TASKS_FILTER = { state: "CREATED" }

/** A world diagram, read from c8-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(
    `../../../../packages/connectors/c8/c8-core/world/${process}.bpmn`,
    import.meta.url,
  )
  return readFileSync(file, "utf8")
}

async function seedWorld(engine: C8SeedEngine): Promise<void> {
  const diagrams = Object.fromEntries(
    WORLD_DEPLOYMENTS.map(({ process }) => [process, worldDiagram(process)]),
  )
  await C8WorldSeed.seed(engine, {
    deployments: WORLD_DEPLOYMENTS,
    instances: WORLD_INSTANCES,
    localVariable: WORLD_LOCAL_VARIABLE,
    diagrams,
  })
}

/** How many rows the search at `path` lists for `filter`, -1 where it fails. */
async function rowsOf(engine: C8SeedEngine, path: string, filter: object): Promise<number> {
  const request = { filter, page: { limit: 100 } }
  const answer = await engine.send(`${engine.url}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })
  if (!answer.ok) return -1
  return (JSON.parse(await answer.text()) as { readonly items: readonly unknown[] }).items.length
}

/** Waits until the cluster lists the jobs without retries and the open user tasks recorded. */
async function untilExported(engine: C8SeedEngine): Promise<void> {
  const deadline = Date.now() + EXPORTED_WITHIN_MS
  const expected = [WITHOUT_RETRIES, recorded.tasks.open]
  for (;;) {
    const listed = await Promise.all([
      rowsOf(engine, "/jobs/search", JOBS_FILTER),
      rowsOf(engine, "/user-tasks/search", TASKS_FILTER),
    ])
    if (listed.every((rows, index) => rows === expected[index])) return
    if (Date.now() > deadline) {
      throw new Error(`the cluster lists ${listed.join(" and ")}, not ${expected.join(" and ")}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

describe.skipIf(leg === undefined)(
  `pulse against ${leg?.image ?? ""} with H2, security ${leg?.security ?? ""}`,
  () => {
    let workdir: string | undefined
    let starting: Promise<RunningC8Cluster> | undefined
    let tripwire: Tripwire | undefined
    let suite: ClusterSuite | undefined

    beforeAll(async () => {
      assertCliBuilt()
      // resolved, so paths printed by the CLI compare equal (macOS: /var → /private/var)
      workdir = await realpath(await makeTempDir("pulse-cli-it-camunda8-"))
      const theLeg = required(leg, "the leg")
      starting = startC8Cluster(theLeg)
      const cluster = await starting
      tripwire = await tripwireBefore(cluster.url)
      const since = Date.now()
      const seeding = seedEngineOf(cluster.url, cluster.seed)
      await seedWorld(seeding)
      await untilExported(seeding)
      const token =
        cluster.reader.type === "clientCredentials" ? await clientToken(cluster.reader) : undefined
      const signIns = cliLoginsOf(cluster, tripwire.url, token)
      const configFile = join(workdir, "config.json")
      await writeFile(configFile, `${JSON.stringify({ profiles: signIns.profiles })}\n`)
      // the client credentials' token store, the person's login and every other file of the CLI
      // under the workdir
      const env = { ...signIns.env, XDG_CONFIG_HOME: workdir, APPDATA: workdir }
      const defaults = { configFile, env, timeoutMs: RUN_TIMEOUT_MS }
      const run = bindCli(defaults)
      const ledger = new SecretLedger(tokenDirectory(workdir))
      ledger.add(...signIns.secrets)
      const cli: Cli = async (args, options) => {
        const result = await run(args, options)
        expect(secretsShownIn(result, signIns.secrets), result.diagnostics).toEqual([])
        await ledger.expectHidden(result)
        return result
      }
      const start = bindStartCli(defaults)
      suite = {
        leg: theLeg,
        cluster,
        tripwire,
        logins: signIns.logins,
        since,
        cli,
        start,
        workdir,
        configFile,
        ledger,
      }
    }, START_TIMEOUT_MS)

    afterAll(async () => {
      killRunningLogins()
      await tripwire?.close()
      const started = await starting?.catch(() => undefined)
      await started?.stop()
      await removeTempDir(workdir)
    })

    const suiteOf = () => required(suite, "the cluster")
    const person = leg?.security === "oidc"
    // the person's login first, so the reads run as her too, and her session's end last
    if (person) registerPersonLogin(suiteOf)
    registerClusterReads(suiteOf, signInProfilesOf(leg?.security ?? "none"))
    if (person) registerPersonSession(suiteOf)
  },
)

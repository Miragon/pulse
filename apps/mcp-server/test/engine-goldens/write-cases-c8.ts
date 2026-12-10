import { bootServer } from "../boot-server.js"
import { ENGINE } from "./c8-error-goldens.js"
import { clusterWorld } from "./c8-cluster-world.js"
import {
  backpressuredJobUpdate,
  type Camunda8Case,
  conflictingJobUpdate,
  forbiddenJobUpdate,
  RETRIED_INCIDENT_KEY,
  timedOutJobUpdate,
} from "./error-cases-c8.js"
import { type EngineAnswer, type SentRequest, startC8Engine } from "./fake-c8-cluster.js"
import { modelResult } from "./goldens.js"

/**
 * The write cases of the server's Camunda 8 goldens (#842 S5), beside the read cases of
 * error-paths-c8.golden.test.ts: `engine_retry_incident` of the world's open incident on a server
 * with OAuth (the client signed in as `demo`), the cluster's profile `"readOnly": false`, its
 * job's update refused as error-cases-c8.ts answers it; and the call that goes to a cluster whose
 * profile leaves `readOnly` out, the default beside one that takes writes. Each probe names the
 * adapter's `retryIncident` (write-paths.golden.test.ts there), whose failure
 * scripts/error-path-goldens.test.mjs holds it to; the read-only refusal has none to match.
 */

export interface WriteCase {
  readonly name: Camunda8Case
  readonly answer: EngineAnswer
  /** The cluster's profile leaves `readOnly` out, the default beside one that says false. */
  readonly readOnly?: true
}

export const WRITE_CASES: readonly WriteCase[] = [
  { name: "write-forbidden", answer: forbiddenJobUpdate },
  { name: "write-conflict", answer: conflictingJobUpdate },
  { name: "write-backpressure", answer: backpressuredJobUpdate },
  { name: "write-timeout", answer: timedOutJobUpdate },
  { name: "write-read-only", answer: clusterWorld, readOnly: true },
]

/** A cluster that takes writes, on a loopback port nothing listens on: never asked. */
const BESIDE = { url: "http://127.0.0.1:1/v2", flavor: "camunda8", readOnly: false }

/** The profiles of `written` over the cluster at `url`. */
function profilesOf(written: WriteCase, url: string) {
  if (written.readOnly === true) {
    const profiles = { [ENGINE]: { url, flavor: "camunda8" }, writable: BESIDE }
    return { defaultProfile: ENGINE, profiles }
  }
  return { profiles: { [ENGINE]: { url, flavor: "camunda8", readOnly: false } } }
}

/** A request in arrival order, a write's body with the reference the audit line names masked. */
const lineOf = ({ method, target, body }: SentRequest, ref: string) =>
  body === undefined
    ? `${method} ${target}`
    : `${method} ${target} ${body.replaceAll(ref, "<ref>")}`

/**
 * A write case's golden: its profiles, the call, what the model reads, its audit line and the
 * requests the cluster saw, each with the reference masked as `<ref>`.
 */
export async function writeGoldenOf(written: WriteCase, audit: () => readonly string[]) {
  const engine = await startC8Engine(written.answer)
  const engines = profilesOf(written, `${engine.origin}/v2`)
  const args = written.readOnly === true ? {} : { engine: ENGINE }
  try {
    const server = await bootServer({
      signedIn: true,
      env: { ENGINE_BASE_URL: undefined, ENGINES_JSON: JSON.stringify(engines) },
    })
    try {
      const arguments_ = { ...args, incidentId: RETRIED_INCIDENT_KEY }
      const result = await server.client.callTool({
        name: "engine_retry_incident",
        arguments: arguments_,
      })
      const text = (result.content as Array<{ text?: string }>)[0]?.text ?? ""
      const [line = ""] = audit().filter((logged) => logged.startsWith("write "))
      const ref = /ref=(\d+)/.exec(line)?.[1] ?? "none"
      const probe = {
        tool: "engine_retry_incident",
        arguments: arguments_,
        ...(written.readOnly === true ? {} : { matches: `retryIncident ${RETRIED_INCIDENT_KEY}` }),
        failure: result.isError === true ? (/^\[([a-z]\w*)\]/.exec(text)?.[1] ?? null) : null,
        result: modelResult(result),
        audit: line.replace(ref, "<ref>"),
        sent: engine.requests.map((request) => lineOf(request, ref)),
      }
      return { case: written.name, ...engines, probes: [probe] }
    } finally {
      await server.close()
    }
  } finally {
    await engine.close()
  }
}

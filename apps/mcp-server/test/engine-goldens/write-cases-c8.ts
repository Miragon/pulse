import type { Client } from "@modelcontextprotocol/client"
import { bootServer } from "../boot-server.js"
import { ENGINE } from "./c8-error-goldens.js"
import { clusterWorld, INSTANCE_KEY } from "./c8-cluster-world.js"
import {
  backpressuredWrites,
  type Camunda8Case,
  conflictingWrites,
  forbiddenWrites,
  RETRIED_INCIDENT_KEY,
  timedOutWrites,
} from "./error-cases-c8.js"
import {
  type EngineAnswer,
  type LoopbackServer,
  type SentRequest,
  startC8Engine,
} from "./fake-c8-cluster.js"
import { modelResult } from "./goldens.js"

/**
 * The write cases of the server's Camunda 8 goldens (#842 S5, #942), beside the read cases of
 * error-paths-c8.golden.test.ts: the cluster's three writes on a server with OAuth in the admin
 * toolset, which holds the cancel (the client signed in as `demo`), the cluster's profile
 * `"readOnly": false`, each write refused as error-cases-c8.ts answers it: `engine_retry_incident`
 * of the world's open incident, `engine_change_variable` and `engine_cancel_process_instance` of
 * the world's instance, the cancel on its plan's token, as a model sends it after the plan; and
 * the calls that go to a cluster whose profile leaves `readOnly` out, the default beside one that
 * takes writes. Each probe names the C8 adapter's call (write-paths.golden.test.ts there) whose
 * failure scripts/error-path-goldens.test.mjs holds it to; the read-only refusals have none to
 * match. A cluster answers no 409 to a change of an instance's own variables, so the conflict
 * holds the retry and the cancel.
 */

/** One write of a case: its tool, its arguments but the engine, and the adapter's call it matches. */
interface WriteCall {
  readonly tool: string
  readonly arguments: Readonly<Record<string, unknown>>
  readonly matches: string
}

export interface WriteCase {
  readonly name: Camunda8Case
  readonly answer: EngineAnswer
  readonly calls: readonly WriteCall[]
  /** The cluster's profile leaves `readOnly` out, the default beside one that says false. */
  readonly readOnly?: true
}

const RETRY: WriteCall = {
  tool: "engine_retry_incident",
  arguments: { incidentId: RETRIED_INCIDENT_KEY },
  matches: `retryIncident ${RETRIED_INCIDENT_KEY}`,
}

const VARIABLE_CHANGE: WriteCall = {
  tool: "engine_change_variable",
  arguments: { processInstanceId: INSTANCE_KEY, variableName: "amount", valueJson: "250" },
  matches: `setVariable ${INSTANCE_KEY}`,
}

const CANCEL: WriteCall = {
  tool: "engine_cancel_process_instance",
  arguments: { processInstanceId: INSTANCE_KEY, reason: "The customer withdrew the order." },
  matches: `cancelInstance ${INSTANCE_KEY}`,
}

const EVERY_WRITE = [RETRY, VARIABLE_CHANGE, CANCEL]

export const WRITE_CASES: readonly WriteCase[] = [
  { name: "write-forbidden", answer: forbiddenWrites, calls: EVERY_WRITE },
  { name: "write-conflict", answer: conflictingWrites, calls: [RETRY, CANCEL] },
  { name: "write-backpressure", answer: backpressuredWrites, calls: EVERY_WRITE },
  { name: "write-timeout", answer: timedOutWrites, calls: EVERY_WRITE },
  { name: "write-read-only", answer: clusterWorld, calls: EVERY_WRITE, readOnly: true },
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

/** The token a plan answers with (W7 (c) of #842), none for an error's text, which is no JSON. */
function planTokenOf(result: unknown): string | undefined {
  const [{ text }] = (result as { content: Array<{ text: string }> }).content
  try {
    return (JSON.parse(text) as { planToken?: string }).planToken
  } catch {
    return undefined
  }
}

/** A write as a model sends it: once, and where it answered its plan, again with the plan's token. */
async function callOnItsPlan(client: Client, name: string, args: Record<string, unknown>) {
  const first = await client.callTool({ name, arguments: args })
  const planToken = planTokenOf(first)
  if (planToken === undefined) return { result: first, args }
  const confirmed = { ...args, planToken }
  return { result: await client.callTool({ name, arguments: confirmed }), args: confirmed }
}

/**
 * One write's probe: its arguments (a plan's token masked as `<plan token>`), what the model reads
 * of its last call, its audit line and the requests the cluster saw while it ran, each with the
 * reference masked as `<ref>`.
 */
async function probeOf(
  client: Client,
  engine: LoopbackServer,
  written: WriteCase,
  call: WriteCall,
  audit: () => readonly string[],
) {
  const [requestsBefore, linesBefore] = [engine.requests.length, audit().length]
  const engineArg = written.readOnly === true ? {} : { engine: ENGINE }
  const { result, args } = await callOnItsPlan(client, call.tool, {
    ...engineArg,
    ...call.arguments,
  })
  const text = (result.content as Array<{ text?: string }>)[0]?.text ?? ""
  const [line = ""] = audit()
    .slice(linesBefore)
    .filter((logged) => logged.startsWith("write "))
  const ref = /ref=(\d+)/.exec(line)?.[1] ?? "none"
  const planToken = "planToken" in args ? { planToken: "<plan token>" } : {}
  return {
    tool: call.tool,
    arguments: { ...args, ...planToken },
    ...(written.readOnly === true ? {} : { matches: call.matches }),
    failure: result.isError === true ? (/^\[([a-z]\w*)\]/.exec(text)?.[1] ?? null) : null,
    result: modelResult(result),
    audit: line.replace(ref, "<ref>"),
    sent: engine.requests.slice(requestsBefore).map((request) => lineOf(request, ref)),
  }
}

/** A write case's golden: its profiles and a probe per write, in the order the case calls them. */
export async function writeGoldenOf(written: WriteCase, audit: () => readonly string[]) {
  const engine = await startC8Engine(written.answer)
  const engines = profilesOf(written, `${engine.origin}/v2`)
  try {
    const server = await bootServer({
      signedIn: true,
      env: {
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify(engines),
        MCP_ACTIVE_MODULES: "engine:admin",
      },
    })
    try {
      const probes = []
      for (const call of written.calls) {
        probes.push(await probeOf(server.client, engine, written, call, audit))
      }
      return { case: written.name, ...engines, probes }
    } finally {
      await server.close()
    }
  } finally {
    await engine.close()
  }
}

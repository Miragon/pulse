import type { AdapterCall, Probe } from "./c8-error-goldens.js"
import { ENGINE } from "./c8-error-goldens.js"
import { clusterWorld, INSTANCE_KEY } from "./c8-cluster-world.js"
import type { EngineAnswer } from "./fake-c8-cluster.js"

/**
 * An instance's own variables in the error-path goldens of Camunda 8 (#841 M3,
 * error-paths-c8.golden.test.ts): the probes of `engine_get_process_instance_variables`, each read
 * of an instance held to the adapter's read of it (`getInstanceDetail`), and the world's answer to
 * a variable read by its name, which the cluster's world (c8-cluster-world.ts, a copy each surface
 * keeps equal) does not serve.
 */

const DETAIL: AdapterCall = `getInstanceDetail ${INSTANCE_KEY}`

/** The search of one variable by its name, read whole. */
const NAMED_SEARCH = "/v2/variables/search?truncateValues=false"

const variablesProbe = (args: Readonly<Record<string, unknown>>, matches?: AdapterCall): Probe => ({
  tool: "engine_get_process_instance_variables",
  arguments: { engine: ENGINE, ...args },
  ...(matches === undefined ? {} : { matches }),
})

/**
 * Where the cluster knows no instance: by its key a NOT_FOUND, no failure, as the adapter's read
 * returns none; by an id the cluster gives no instance, refused before anything is sent.
 */
export const MISSING_VARIABLES: readonly Probe[] = [
  variablesProbe({ processInstanceId: INSTANCE_KEY }, DETAIL),
  variablesProbe({ processInstanceId: "f81d4fae-7dec-11d0-a765-00a0c91e6bf6" }),
]

/** The world's instance: its variables, `big` with its digits, and a name it lacks refused. */
export const LISTED_VARIABLES: readonly Probe[] = [
  variablesProbe({ processInstanceId: INSTANCE_KEY }, DETAIL),
  variablesProbe({ processInstanceId: INSTANCE_KEY, variableName: "orderId" }, DETAIL),
]

/** `answer`, and a variable by its name: the world's variables, those that bear it. */
export function namingVariables(answer: EngineAnswer): EngineAnswer {
  return (request) => {
    if (request.target !== NAMED_SEARCH) return answer(request)
    const { filter } = JSON.parse(request.body ?? "{}") as { filter?: { name?: string } }
    const listed = clusterWorld({ ...request, target: "/v2/variables/search" })
    const { items } = listed.body as { items: Array<{ name: string }> }
    const named = items.filter(({ name }) => name === filter?.name)
    const cursor = named.length === 0 ? null : "WzkwMDcxOTkyNTQ3NDEwMDVd"
    const page = { totalItems: named.length, hasMoreTotalItems: false }
    return { body: { items: named, page: { ...page, startCursor: cursor, endCursor: cursor } } }
  }
}

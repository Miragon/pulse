/**
 * The requests of a read of a cluster as `--dry-run` shows them, with nothing sent: a transport
 * that keeps each request c8-core would send, built as the cluster's transport builds it
 * (transport.ts), and answers none but the topology. Every read of c8-core waits for its version
 * floor, so the topology is answered with a version the floor lets pass unread (one it cannot
 * parse), and the reads behind it send their first requests, which no answer shapes; every other
 * request waits for an answer that never comes, so what follows from the answers is never asked.
 */

import type { CamundaTransport } from "@miragon/pulse-c8-core"
import type { HttpRequest } from "../../http/types.js"
import type { Target } from "../../operation/request.js"
import { clusterRequest } from "./transport.js"

/** The version of the planned topology: no version, which c8-core's floor lets pass. */
const NO_VERSION = { gatewayVersion: "" }

/** A transport of the cluster at `target` that sends nothing, and the requests it kept. */
export function plannedTransport(target: Target): {
  readonly transport: CamundaTransport
  readonly requests: readonly HttpRequest[]
} {
  const requests: HttpRequest[] = []
  const unanswered = (request: HttpRequest) => {
    requests.push(request)
    return new Promise<never>(() => undefined)
  }
  const transport: CamundaTransport = {
    get: (path) => {
      if (path !== "/topology") return unanswered(clusterRequest(target, "GET", path))
      requests.push(clusterRequest(target, "GET", path))
      return Promise.resolve(NO_VERSION)
    },
    post: (path, body) => unanswered(clusterRequest(target, "POST", path, { body })),
    text: (path) => unanswered(clusterRequest(target, "GET", path)),
    failure: () => undefined,
  }
  return { transport, requests }
}

/** Once every read started has sent what it sends without an answer. */
export function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

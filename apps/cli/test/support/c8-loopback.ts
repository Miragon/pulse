/**
 * The types the cluster world and its error-path cases are written in (c8-cluster-world.ts,
 * error-cases-c8.ts, copies of the C8 adapter's): a request as the loopback engine records it, with
 * the body a cluster's search would carry, and an answer that always replies, as a cluster does.
 * The loopback engine (loopback-engine.ts) takes such an answer as it is. It records no body: no
 * command of the CLI sends a search to a cluster, so the world's element search, which reads one,
 * is never asked.
 */

import type { EngineReply, SentRequest as RecordedRequest } from "./loopback-engine.js"

export type { EngineReply }

export interface SentRequest extends RecordedRequest {
  readonly body?: string
}

export type EngineAnswer = (request: SentRequest) => EngineReply

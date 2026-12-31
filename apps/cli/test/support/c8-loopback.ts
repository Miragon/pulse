/**
 * The types the cluster world and its error-path cases are written in (c8-cluster-world.ts,
 * error-cases-c8.ts, copies of the C8 adapter's): a request as the loopback engine hands it over,
 * with the body a cluster's search carries, and an answer that always replies, as a cluster does.
 * The loopback engine (loopback-engine.ts) takes such an answer as it is.
 */

import type { EngineReply, SentRequest } from "./loopback-engine.js"

export type { EngineReply, SentRequest }

export type EngineAnswer = (request: SentRequest) => EngineReply

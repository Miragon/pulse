/**
 * A Camunda 8 cluster for in-process tests: a fetch that answers every request by its target with
 * the cluster world (c8-cluster-world.ts, the error-path goldens' copy of the C8 adapter's world)
 * or another answer of the same kind, and records it. A unit test and a documented cluster example
 * so read what the goldens' loopback cluster answers.
 */

import { clusterWorld } from "./c8-cluster-world.js"
import type { EngineAnswer, EngineReply, SentRequest } from "./c8-loopback.js"

/** The REST root of the cluster the tests read: the default of the flavor camunda8. */
export const CLUSTER_URL = "http://localhost:8080/v2"

export interface FakeCluster {
  readonly fetch: typeof globalThis.fetch
  readonly requests: SentRequest[]
}

/** `reply` as fetch resolves it: JSON for a `body`, a `raw` text byte for byte. */
function responseOf(reply: EngineReply): Response {
  const { status = 200, body, raw, headers = {} } = reply
  const type = reply.contentType ?? (body === undefined ? undefined : "application/json")
  const text = raw ?? (body === undefined ? null : JSON.stringify(body))
  return new Response(text, {
    status,
    headers: { ...(type === undefined ? {} : { "content-type": type }), ...headers },
  })
}

/** A request as the cluster sees it: its method, target and Authorization. */
function sentOf(input: string | URL | Request, init: RequestInit | undefined): SentRequest {
  const url = new URL(typeof input === "string" ? input : "url" in input ? input.url : input.href)
  const authorization = new Headers(init?.headers).get("authorization")
  return {
    method: init?.method ?? "GET",
    target: `${url.pathname}${url.search}`,
    ...(authorization === null ? {} : { authorization }),
    ...(typeof init?.body === "string" ? { body: init.body } : {}),
  }
}

/** A cluster answering through `answer`, the world by default. */
export function fakeCluster(answer: EngineAnswer = clusterWorld): FakeCluster {
  const requests: SentRequest[] = []
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const request = sentOf(input, init)
    requests.push(request)
    return Promise.resolve(responseOf(answer(request)))
  }
  return { fetch, requests }
}

/** Whether `input` asks a cluster: its path lies below `/v2`, the REST root of every cluster. */
export function asksCluster(input: string | URL | Request): boolean {
  const url = new URL(typeof input === "string" ? input : "url" in input ? input.url : input.href)
  return url.pathname === "/v2" || url.pathname.startsWith("/v2/")
}

/**
 * A person's login on a Camunda 8 cluster for the tests of `pulse auth` and the reads there: the
 * fake identity provider and the in-process cluster on one fetch, a runtime at T0 whose browser
 * completes a login, and a config file whose `cluster` profile signs in with `oauth` on the
 * cluster's default root.
 */

import type { EngineAnswer } from "./c8-loopback.js"
import { fakeCluster } from "./fake-cluster.js"
import { fakeIdp, ISSUER, routeFetch } from "./fake-idp.js"
import { CONFIG_PATH, execute, fakeRuntime, type FakeRuntime } from "./fake-runtime.js"

export const T0 = 1_700_000_000_000

/** The settings of a person's login on the cluster, as a camunda8 profile stores them. */
export const CLUSTER_LOGIN = {
  type: "oauth",
  issuer: ISSUER,
  clientId: "pulse-cli",
  audience: "orchestration-api",
}

/** The config file: `cluster` (the default) logs in on the cluster, `profiles` beside it. */
export function clusterFile(profiles: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({
    defaultProfile: "cluster",
    profiles: { cluster: { flavor: "camunda8", auth: CLUSTER_LOGIN }, ...profiles },
  })
}

type Run = Parameters<typeof execute>[0]

export interface ClusterLoginOptions {
  readonly answer?: EngineAnswer
  readonly env?: Record<string, string>
  readonly files?: Record<string, string>
}

/**
 * The identity provider, the cluster, and `pulse` (its `run`, passed in because test support code
 * must not import the CLI layer) on a runtime that reaches both.
 */
export function clusterLogin(run: Run, options: ClusterLoginOptions = {}) {
  const idp = fakeIdp()
  const cluster = fakeCluster(options.answer)
  const browser = async (url: string, runtime: FakeRuntime) => {
    await runtime.loopback.request("/callback", idp.authorize(url))
    return true
  }
  const runtime = fakeRuntime({
    fetch: routeFetch(idp, cluster.fetch),
    now: () => T0,
    browser,
    env: options.env ?? {},
    files: options.files ?? { [CONFIG_PATH]: clusterFile() },
  })
  const cli = (args: readonly string[]) => {
    runtime.stdout.chunks.length = 0
    runtime.stderr.chunks.length = 0
    return execute(run, args, runtime)
  }
  return { idp, cluster, runtime, cli }
}

/** The Authorization headers the cluster was sent, in order. */
export const sentAuthorizations = (cluster: ReturnType<typeof fakeCluster>) =>
  cluster.requests.map((request) => request.authorization)

export function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

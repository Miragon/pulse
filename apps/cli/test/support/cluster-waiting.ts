/**
 * A wait for an instance of a Camunda 8 cluster in the unit tests of `pulse wait` on one: a
 * cluster's port whose watch gives looks one after the other, and a cluster whose instances change
 * while the CLI sleeps, for the wait through `run()`.
 */

import type {
  ClusterInspected,
  ClusterInstanceData,
} from "../../src/engine-port/cluster-inspection.js"
import type { ClusterPort } from "../../src/engine-port/cluster-port.js"
import type { ClusterLook, ClusterWaitAsk } from "../../src/engine-port/cluster-waiting.js"
import type { EngineAnswer } from "./c8-loopback.js"
import { inspectPortOf, instancesWorld, ORDER_INSTANCE } from "./cluster-inspection.js"
import type { PlainInstance } from "./cluster-inspection.js"

/** A clock that `sleep` advances at once, from 0. */
function clock() {
  let at = 0
  const notices: string[] = []
  return {
    now: () => at,
    sleep: (ms: number) => {
      at += ms
      return Promise.resolve()
    },
    notice: (line: string) => {
      notices.push(line)
    },
    notices,
  }
}

/**
 * A wait whose looks are `looks` and that then shows `instance`, after the answers `before` it
 * where the view lags.
 */
export function waitingOn(
  looks: readonly [ClusterLook, ...ClusterLook[]],
  instance: ClusterInstanceData = ORDER_INSTANCE,
  before: readonly (ClusterInspected | Error)[] = [],
) {
  const { port: inspecting, asked: inspected } = inspectPortOf()
  const watched: ClusterWaitAsk[] = []
  const shown: ClusterInspected = { kind: "inspected", instance }
  const left = [...before]
  const view = () => {
    const next = left.shift() ?? shown
    if (next instanceof Error) throw next
    return next
  }
  const toLook = [...looks]
  const port: ClusterPort = {
    ...inspecting,
    inspect: async (ask) => {
      await inspecting.inspect(ask)
      return view()
    },
    watch: (ask) => {
      watched.push(ask)
      return {
        look: () => Promise.resolve((toLook.length > 1 ? toLook.shift() : toLook[0]) ?? looks[0]),
      }
    },
  }
  return { deps: { cluster: port, ...clock() }, watched, inspected }
}

/** What the instances of a cluster are from `after` ms of sleep on. */
export type Moment = readonly [after: number, instances: readonly PlainInstance[]]

/** A cluster whose instances follow `moments` while the CLI sleeps (`onSleep`). */
export function changingWorld(moments: readonly Moment[]) {
  let slept = 0
  const answer: EngineAnswer = (request) => {
    const [, instances = []] = moments.filter(([after]) => after <= slept).at(-1) ?? []
    return instancesWorld(instances)(request)
  }
  const onSleep = (ms: number) => {
    slept += ms
  }
  return { answer, onSleep }
}

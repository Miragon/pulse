import { IncidentId, InstanceId } from "@miragon/pulse-engine-core"
import type { EngineCommands } from "@miragon/pulse-runtime-view/ports"
import { INSTANCE_KEY } from "./cluster-world.js"
import {
  backpressuredWrites,
  type Camunda8Case,
  conflictingWrites,
  forbiddenWrites,
  RETRIED_INCIDENT_KEY,
  timedOutWrites,
} from "./error-cases.js"
import type { EngineAnswer } from "./loopback-engine.js"

export interface WriteCall {
  readonly call: string
  readonly write: (commands: EngineCommands) => Promise<void> | undefined
}

const RETRY: WriteCall = {
  call: `retryIncident ${RETRIED_INCIDENT_KEY}`,
  write: (commands) => commands.retryIncident?.(IncidentId(RETRIED_INCIDENT_KEY)),
}

const VARIABLE_CHANGE: WriteCall = {
  call: `setVariable ${INSTANCE_KEY}`,
  write: (commands) =>
    commands.setVariable?.(InstanceId(INSTANCE_KEY), { name: "amount", valueJson: "250" }),
}

const CANCEL: WriteCall = {
  call: `cancelInstance ${INSTANCE_KEY}`,
  write: (commands) =>
    commands.cancelInstance?.(InstanceId(INSTANCE_KEY), "The customer withdrew the order."),
}

const EVERY_WRITE = [RETRY, VARIABLE_CHANGE, CANCEL]

interface RefusedWrite {
  readonly name: Camunda8Case
  readonly answer: EngineAnswer
  readonly calls: readonly WriteCall[]
}

export const WRITE_CASES: readonly RefusedWrite[] = [
  { name: "write-forbidden", answer: forbiddenWrites, calls: EVERY_WRITE },
  { name: "write-conflict", answer: conflictingWrites, calls: [RETRY, CANCEL] },
  { name: "write-backpressure", answer: backpressuredWrites, calls: EVERY_WRITE },
  { name: "write-timeout", answer: timedOutWrites, calls: EVERY_WRITE },
]

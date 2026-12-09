import {
  backpressuredJobUpdate,
  type Camunda8Case,
  conflictingJobUpdate,
  forbiddenJobUpdate,
  timedOutJobUpdate,
} from "./error-cases.js"
import type { EngineAnswer } from "./loopback-engine.js"

interface RefusedWrite {
  readonly name: Camunda8Case
  readonly answer: EngineAnswer
}

export const WRITE_CASES: readonly RefusedWrite[] = [
  { name: "write-forbidden", answer: forbiddenJobUpdate },
  { name: "write-conflict", answer: conflictingJobUpdate },
  { name: "write-backpressure", answer: backpressuredJobUpdate },
  { name: "write-timeout", answer: timedOutJobUpdate },
]

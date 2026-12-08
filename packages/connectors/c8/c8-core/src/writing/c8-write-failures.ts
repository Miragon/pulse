import type { RuntimeFailure } from "@miragon/pulse-engine-core"
import { C8Failures } from "../c8-failures.js"
import type {
  CamundaAnsweredFailure,
  CamundaFailure,
  CamundaTransportFailure,
  CamundaTransportReason,
} from "../port/camunda-failure.js"
import { MissingResources } from "../rest/missing-resources.js"

export interface C8WriteVerdict {
  readonly kind: RuntimeFailure
  readonly mayHaveApplied: boolean
}

const REFUSED_CHANGES: ReadonlySet<number> = new Set([400, 409])
const BACKPRESSURE = 503
const FIRST_SERVER_ERROR = 500
const REASONS_AFTER_SENDING: ReadonlySet<CamundaTransportReason> = new Set([
  "deadline",
  "connection",
  "too-large",
  "invalid-answer",
])

export class C8WriteFailures {
  static of(failure: CamundaFailure | undefined): C8WriteVerdict {
    if (MissingResources.named(failure)) {
      return { kind: "rejected", mayHaveApplied: false }
    }
    switch (failure?.kind) {
      case undefined:
        return { kind: "unexpectedResponse", mayHaveApplied: true }
      case "answered":
        return C8WriteFailures.answered(failure)
      case "transport":
        return C8WriteFailures.unanswered(failure)
      case "token":
        return { kind: C8Failures.kindOf(failure), mayHaveApplied: false }
    }
  }

  private static answered(failure: CamundaAnsweredFailure): C8WriteVerdict {
    const { status } = failure
    if (REFUSED_CHANGES.has(status)) {
      return { kind: "rejected", mayHaveApplied: false }
    }
    const unknown = status >= FIRST_SERVER_ERROR && status !== BACKPRESSURE
    return { kind: C8Failures.kindOf(failure), mayHaveApplied: unknown }
  }

  private static unanswered(failure: CamundaTransportFailure): C8WriteVerdict {
    if (failure.reason === "refused-write") {
      return { kind: "unsupported", mayHaveApplied: false }
    }
    const unknownUnlessSaid = REASONS_AFTER_SENDING.has(failure.reason)
    const mayHaveApplied = failure.mayHaveApplied ?? unknownUnlessSaid
    return { kind: C8Failures.kindOf(failure), mayHaveApplied }
  }
}

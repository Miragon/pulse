import { C8Failures, type C8WordsOf } from "../c8-failures.js"
import type { CamundaFailure } from "../port/camunda-failure.js"
import type { CamundaTransport, CamundaWriteMethod } from "../port/camunda-transport.js"
import { MissingResources } from "../rest/missing-resources.js"
import { C8WriteError } from "./c8-write-error.js"
import { C8WriteFailures } from "./c8-write-failures.js"

export interface C8Write {
  readonly method: CamundaWriteMethod
  readonly path: string
  readonly bodyText?: string
  readonly permission: string
}

const READS_ONLY = "This connection only reads the cluster, so the change was not sent."
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."
const SENTENCE_END = /[.!?…]$/u

export class C8Writes {
  private readonly failures: C8Failures

  constructor(
    private readonly transport: CamundaTransport,
    wordsOf: C8WordsOf,
  ) {
    this.failures = new C8Failures(transport, wordsOf)
  }

  ensureWrites(): void {
    if (this.transport.write === undefined) {
      throw C8Writes.readsOnly()
    }
  }

  async send(write: C8Write): Promise<unknown> {
    const { transport } = this
    if (transport.write === undefined) {
      throw C8Writes.readsOnly()
    }
    try {
      return await transport.write(write.method, write.path, write.bodyText)
    } catch (error: unknown) {
      throw this.errorOf(error, write.permission)
    }
  }

  namesMissing(error: C8WriteError): boolean {
    return MissingResources.named(this.transport.failure(error.cause))
  }

  private errorOf(error: unknown, permission: string): C8WriteError {
    const failure = this.transport.failure(error)
    const { kind, mayHaveApplied } = C8WriteFailures.of(failure)
    const { message, hint } = this.failures.wordsFor(error, kind)
    const clusterLacksPermission = failure?.kind === "answered" && kind === "forbidden"
    const shown = clusterLacksPermission ? C8Writes.grantHint(permission) : hint
    const unsaid = mayHaveApplied && !C8Writes.saidByTheWire(failure)
    return new C8WriteError(kind, unsaid ? C8Writes.unsure(message) : message, {
      cause: error,
      mayHaveApplied,
      ...(shown === undefined ? {} : { hint: shown }),
    })
  }

  private static saidByTheWire(failure: CamundaFailure | undefined): boolean {
    return failure?.kind === "transport" && failure.mayHaveApplied === true
  }

  private static unsure(message: string): string {
    const sentence = SENTENCE_END.test(message) ? message : `${message}.`
    return `${sentence} ${MAY_HAVE_APPLIED}`
  }

  private static readsOnly(): C8WriteError {
    return new C8WriteError("unsupported", READS_ONLY, { mayHaveApplied: false })
  }

  private static grantHint(permission: string): string {
    return `This change needs the permission ${permission} on the cluster: grant it to the user or client Pulse signs in with.`
  }
}

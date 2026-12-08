import { C8Failures, type C8WordsOf } from "../c8-failures.js"
import type { CamundaTransport, CamundaWriteMethod } from "../port/camunda-transport.js"
import { C8WriteError } from "./c8-write-error.js"
import { C8WriteFailures } from "./c8-write-failures.js"

export interface C8Write {
  readonly method: CamundaWriteMethod
  readonly path: string
  readonly bodyText?: string
  readonly permission: string
}

const READS_ONLY = "This connection only reads the cluster, so the change was not sent."

export class C8Writes {
  private readonly failures: C8Failures

  constructor(
    private readonly transport: CamundaTransport,
    wordsOf: C8WordsOf,
  ) {
    this.failures = new C8Failures(transport, wordsOf)
  }

  async send(write: C8Write): Promise<unknown> {
    const { transport } = this
    if (transport.write === undefined) {
      throw new C8WriteError("unsupported", READS_ONLY, { mayHaveApplied: false })
    }
    try {
      return await transport.write(write.method, write.path, write.bodyText)
    } catch (error: unknown) {
      throw this.errorOf(error, write.permission)
    }
  }

  private errorOf(error: unknown, permission: string): C8WriteError {
    const failure = this.transport.failure(error)
    const { kind, mayHaveApplied } = C8WriteFailures.of(failure)
    const { message, hint } = this.failures.wordsFor(error, kind)
    const clusterLacksPermission = failure?.kind === "answered" && kind === "forbidden"
    const shown = clusterLacksPermission ? C8Writes.grantHint(permission) : hint
    return new C8WriteError(kind, message, {
      cause: error,
      mayHaveApplied,
      ...(shown === undefined ? {} : { hint: shown }),
    })
  }

  private static grantHint(permission: string): string {
    return `This change needs the permission ${permission} on the cluster: grant it to the user or client Pulse signs in with.`
  }
}

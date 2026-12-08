import type { IncidentId, IncidentRetries } from "@miragon/pulse-engine-core"
import { C8Failures, type C8WordsOf } from "../c8-failures.js"
import { Keys } from "../mapping/keys.js"
import type { CamundaTransport } from "../port/camunda-transport.js"
import { VersionFloor } from "../reading/version-floor.js"
import { type CamundaClient, type IncidentView, RestCamundaClient } from "../rest/index.js"
import type { C8WriteError } from "./c8-write-error.js"
import { C8Writes } from "./c8-writes.js"
import { RetriedIncidents } from "./retried-incidents.js"

export interface C8CommandsOptions {
  readonly wordsOf: C8WordsOf
  readonly operationReference: () => number
}

interface C8CommandParts {
  readonly client: CamundaClient
  readonly floor: VersionFloor
  readonly writes: C8Writes
  readonly failures: C8Failures
}

const PERMISSION = "UPDATE_PROCESS_INSTANCE"

export class C8Commands implements IncidentRetries {
  private constructor(
    private readonly parts: C8CommandParts,
    private readonly operationReference: () => number,
  ) {}

  static over(transport: CamundaTransport, options: C8CommandsOptions): C8Commands {
    const client = new RestCamundaClient(transport)
    const parts: C8CommandParts = {
      client,
      floor: new VersionFloor(client),
      writes: new C8Writes(transport, options.wordsOf),
      failures: new C8Failures(transport, options.wordsOf),
    }
    return new C8Commands(parts, options.operationReference)
  }

  async retryIncident(incidentId: IncidentId): Promise<void> {
    const { writes } = this.parts
    writes.ensureWrites()
    const jobKey = RetriedIncidents.jobOf(incidentId, await this.openIncident(incidentId))
    const operationReference = this.operationReference()
    await writes.send({
      method: "PATCH",
      path: `/jobs/${encodeURIComponent(jobKey)}`,
      bodyText: JSON.stringify({ changeset: { retries: 1 }, operationReference }),
      permission: PERMISSION,
    })
    try {
      await writes.send({
        method: "POST",
        path: `/incidents/${incidentId}/resolution`,
        bodyText: JSON.stringify({ operationReference }),
        permission: PERMISSION,
      })
    } catch (error: unknown) {
      const failed = error as C8WriteError
      throw RetriedIncidents.unresolved(incidentId, failed, writes.namesMissing(failed))
    }
  }

  private async openIncident(incidentId: IncidentId): Promise<IncidentView | undefined> {
    const { client, floor, failures } = this.parts
    try {
      await floor.checked()
      return Keys.isKey(incidentId) ? await client.incident(incidentId) : undefined
    } catch (error: unknown) {
      throw failures.errorOf(error)
    }
  }
}

/**
 * The running instances the web app's search finds in the runtime (`GET /process-instance`), for
 * an engine whose history misses running instances (history level NONE, a cleanup by removal time
 * at start), where the history's search finds none of them: the instance with a text as its id
 * (where the text can be an engine id, `isEngineId`) and up to `most` with it as their exact
 * business key, in the runtime's order, each with its version (`GET /process-definition` by id),
 * whether it holds an open incident (`withIncidentAmong`, "with incident" as every search flags it)
 * and, for one the runtime does not list among its roots (`rootProcessInstances`), the instance
 * that called it (`subProcessInstance`). The runtime holds no ended instance, so none is found here,
 * and it keeps no start time. The search's alone: the instance lists never read it (the owner's
 * decision of 2026-11-19 holds for them).
 */

import { InstanceId, type InstanceSummary } from "@miragon/pulse-engine-core"
import { type EnginePort, PARALLEL } from "../port.js"
import { field, num, type Rec, str, yes } from "../records.js"
import { listByIds } from "../requests.js"
import { compact, mapLimit } from "../util.js"
import { withIncidentAmong } from "../with-incident.js"
import { definitionRefOf } from "./definition-refs.js"
import { isEngineId } from "./engine-ids.js"

/** The running instances found: by the id, by the business key, and whether more have the key. */
export interface RunningFinds {
  readonly byId: readonly InstanceSummary[]
  readonly byBusinessKey: readonly InstanceSummary[]
  readonly cut: boolean
}

interface Listed {
  readonly rows: readonly Rec[]
  readonly cut: boolean
}

const NONE: Listed = { rows: [], cut: false }

const INSTANCES = "getProcessInstances"

/** What the rows found name beyond themselves: their versions, their incidents, their callers. */
interface Around {
  readonly definitions: ReadonlyMap<string, Rec>
  readonly withIncident: ReadonlySet<string>
  readonly callers: ReadonlyMap<string, string>
}

const NOTHING_AROUND: Around = {
  definitions: new Map(),
  withIncident: new Set(),
  callers: new Map(),
}

/** The ids of `rows`, each once, a row without one left out. */
function idsOf(rows: readonly Rec[]): string[] {
  return [...new Set(rows.flatMap((row) => str(row, "id") ?? []))]
}

/** Finds running instances by id or business key in the runtime of an engine. */
export class RunningFinder {
  constructor(private readonly port: EnginePort) {}

  /** The running instances with `text` as their id or exact business key, `most` by the key. */
  async find(text: string, most: number): Promise<RunningFinds> {
    const [byId, byKey] = await Promise.all([
      isEngineId(text) ? this.listed({ processInstanceIds: text }, 1) : NONE,
      this.listed({ businessKey: text }, most),
    ])
    const around = await this.around([...byId.rows, ...byKey.rows])
    return {
      byId: RunningFinder.summaries(byId.rows, around),
      byBusinessKey: RunningFinder.summaries(byKey.rows, around),
      cut: byKey.cut,
    }
  }

  private async listed(query: Readonly<Record<string, string>>, most: number): Promise<Listed> {
    const page = await this.port.list(INSTANCES, query, most)
    return { rows: page.items, cut: page.truncated }
  }

  private async around(rows: readonly Rec[]): Promise<Around> {
    const ids = idsOf(rows)
    if (ids.length === 0) {
      return NOTHING_AROUND
    }
    const versions = [...new Set(rows.map((row) => field(row, "definitionId")))]
    const [definitions, withIncident, roots] = await Promise.all([
      listByIds(this.port, {
        operationId: "getProcessDefinitions",
        key: "processDefinitionIdIn",
        ids: versions,
      }),
      withIncidentAmong(this.port, ids),
      listByIds(this.port, {
        operationId: INSTANCES,
        key: "processInstanceIds",
        ids,
        query: { rootProcessInstances: "true" },
      }),
    ])
    const rootIds = new Set(idsOf(roots))
    return {
      definitions: new Map(definitions.map((definition) => [field(definition, "id"), definition])),
      withIncident,
      callers: await this.callersOf(ids.filter((id) => !rootIds.has(id))),
    }
  }

  /** The instance that called each of `called`, eight reads at a time. */
  private async callersOf(called: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const callers = await mapLimit(called, PARALLEL, async (id) => {
      const page = await this.port.list(INSTANCES, { subProcessInstance: id }, 1)
      return [id, str(page.items[0], "id")] as const
    })
    return new Map(
      callers.flatMap(([id, caller]) => (caller === undefined ? [] : [[id, caller] as const])),
    )
  }

  /** Each row as the contract's summary; one without an id or a version the engine names is none. */
  private static summaries(rows: readonly Rec[], around: Around): InstanceSummary[] {
    return rows.flatMap((row) => {
      const id = str(row, "id")
      const definition = around.definitions.get(field(row, "definitionId"))
      const version = num(definition, "version")
      if (id === undefined || definition === undefined || version === undefined) {
        return []
      }
      const caller = around.callers.get(id)
      return [
        {
          id: InstanceId(id),
          definition: definitionRefOf({
            id: field(definition, "id"),
            key: field(definition, "key"),
            version,
            tenantId: str(definition, "tenantId") ?? null,
            ...compact({ name: str(definition, "name") }),
          }),
          state: yes(row, "suspended") ? "suspended" : "running",
          hasIncident: around.withIncident.has(id),
          ...compact({
            businessKey: str(row, "businessKey"),
            parentInstanceId: caller === undefined ? undefined : InstanceId(caller),
          }),
        },
      ]
    })
  }
}

import type { JobSummary } from "@miragon/pulse-engine-core"
import type {
  JobCountsData,
  JobListData,
  JobRowData,
  JobScopeData,
  JobSegmentCode,
} from "../format/job-list-data.js"
import { DefinitionJson } from "./definition-json.js"
import type { JobCountsModel, JobListModel, JobScope } from "./job-list-model.js"
import { Fields } from "./present.js"

const SEGMENTS: readonly JobSegmentCode[] = ["all", "withoutRetries"]

export class JobListJson {
  static of(model: JobListModel): JobListData {
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      scope: JobListJson.scope(model.scope),
      segment: model.segment,
      counts: JobListJson.counts(model.counts),
      rows: model.rows.map((job) => JobListJson.row(job)),
      next: model.next ?? null,
      ...(model.part ? { part: true as const } : {}),
    }
  }

  private static scope(scope: JobScope): JobScopeData {
    const { bpmnProcessId, tenantId, definitionId, instanceId, elementId } = scope
    return Fields.present({ bpmnProcessId, tenantId, definitionId, instanceId, elementId })
  }

  private static counts(counts: JobCountsModel): JobCountsData {
    const atLeast = SEGMENTS.filter((segment) => counts[segment].atLeast === true)
    return {
      all: counts.all.count,
      withoutRetries: counts.withoutRetries.count,
      ...(atLeast.length > 0 ? { atLeast } : {}),
    }
  }

  private static row(job: JobSummary): JobRowData {
    const { id, instanceId, definition, elementId, retriesLeft, message, createdAt } = job
    return {
      id,
      ...Fields.present({ instanceId }),
      ...(definition === undefined ? {} : { definition: DefinitionJson.of(definition) }),
      ...Fields.present({ elementId }),
      retriesLeft,
      ...Fields.present({ message, createdAt }),
    }
  }
}

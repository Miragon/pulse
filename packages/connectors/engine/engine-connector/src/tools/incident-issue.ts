import { formatIncidentIssueInput } from "../schemas/index.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import {
  fetchExternalTaskErrorDetails,
  fetchJobStacktrace,
  type Client,
} from "@miragon/pulse-c7-client"
import { incidentRecovery } from "@miragon/pulse-c7-core"
import { getIncident, getProcessDefinition, getProcessInstance } from "@miragon/pulse-c7-client/sdk"
import type {
  IncidentDto,
  ProcessDefinitionDto,
  ProcessInstanceDto,
} from "@miragon/pulse-c7-client/types"
import type { ModuleServer } from "@miragon/pulse-widget-shell/server"
import { z } from "zod"
import { clusterIncidentIssue } from "../data/contract/cluster-incident-issue.js"
import {
  buildIncidentIssuePayload,
  type IncidentIssueInput,
  type IncidentIssuePayload,
  NO_VALUE,
} from "../lib/mcp/incident-issue-draft.js"
import { buildInstanceCockpitUrl, type EngineLink } from "../lib/engine/cockpit-url.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  type ResolvedEngine,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { noneIfMissing } from "../lib/core-adapter/engine-port.js"
import { ENGINE_FORMAT_INCIDENT_ISSUE } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

export interface IncidentIssueConfig {
  /**
   * Operator config (`ENGINE_INCIDENT_ISSUE_REPO`), never an argument: a model-chosen
   * target, steered by injected incident text, would publish diagnostics anywhere.
   */
  repository?: string
}

/** What Camunda 7's REST API answers for an incident, as the draft takes it. */
interface C7IssueInput {
  incident: IncidentDto
  /** The incident's instance, whose business key the draft names; none outside any instance. */
  processInstance?: ProcessInstanceDto | null
  processDefinition?: ProcessDefinitionDto | null
  stacktrace?: string | null
  /** Said in the draft instead of "none available". */
  stacktraceError?: string | null
  engine: EngineLink
  repository: string | null
}

function buildIssueCockpitLink(input: C7IssueInput): string | null {
  const { incident, processInstance, processDefinition, engine } = input
  const instanceId = incident.processInstanceId ?? processInstance?.id
  return processDefinition?.key && instanceId
    ? buildInstanceCockpitUrl(
        engine,
        {
          key: processDefinition.key,
          version: processDefinition.version ?? null,
          definitionId: incident.processDefinitionId ?? null,
          instanceId,
        },
        { tab: "incidents" },
      )
    : null
}

/**
 * Camunda 7's answers as the draft's neutral input: its cockpit is the engine's web app, and the
 * business key its instance's as a cluster's draft names it (#941), `NO_VALUE` where the instance
 * holds none; an incident outside any instance (a timer start event's job) has no row of it.
 */
function c7IssueInput(input: C7IssueInput): IncidentIssueInput {
  const { incident, processInstance, processDefinition, engine } = input
  const cockpitLink = buildIssueCockpitLink(input)
  return {
    incident: {
      id: incident.id,
      type: incident.incidentType,
      elementId: incident.failedActivityId ?? incident.activityId,
      message: incident.incidentMessage,
      definitionId: incident.processDefinitionId,
      instanceId: incident.processInstanceId,
      tenantId: incident.tenantId,
      createdAt: incident.incidentTimestamp,
      rootCauseIncidentId: incident.rootCauseIncidentId,
    },
    definitionKey: processDefinition?.key,
    businessKey: processInstance ? (processInstance.businessKey ?? NO_VALUE) : undefined,
    stacktrace: input.stacktrace,
    stacktraceError: input.stacktraceError,
    webApp: cockpitLink === null ? null : { name: "Cockpit", url: cockpitLink },
    engineName: engine.provider.branding.displayName,
    repository: input.repository,
  }
}

/** The draft of a Camunda 7 incident from its REST answers. */
export function c7IncidentIssuePayload(input: C7IssueInput): IncidentIssuePayload {
  return buildIncidentIssuePayload(c7IssueInput(input))
}

/** A failed load is reported as such, never as "none available". */
async function fetchFailureText(
  client: Client,
  incident: IncidentDto,
): Promise<{ stacktrace: string | null; stacktraceError: string | null }> {
  const recovery = incidentRecovery(incident)
  try {
    const stacktrace =
      recovery.action === "retry-job"
        ? await noneIfMissing(fetchJobStacktrace(client, recovery.jobId))
        : recovery.action === "retry-external-task"
          ? await noneIfMissing(fetchExternalTaskErrorDetails(client, recovery.externalTaskId))
          : null
    return { stacktrace, stacktraceError: null }
  } catch (error) {
    return { stacktrace: null, stacktraceError: (error as Error).message }
  }
}

/** The draft of incident `incidentId` on the Camunda 7 engine `engine`, from its REST API. */
async function c7IncidentIssue(
  { client, baseUrl, cockpitUrl, provider }: ResolvedEngine,
  incidentId: string,
  repository: string | null,
): Promise<IncidentIssuePayload> {
  // The client uses `responseStyle: "data"`, so the SDK's `{data, error}` type is wrong at runtime.
  const incident = await getIncident({ client, path: { id: incidentId } })

  const [processInstance, processDefinition, failure] = await Promise.all([
    incident.processInstanceId
      ? getProcessInstance({ client, path: { id: incident.processInstanceId } })
      : Promise.resolve(null),
    incident.processDefinitionId
      ? getProcessDefinition({ client, path: { id: incident.processDefinitionId } })
      : Promise.resolve(null),
    fetchFailureText(client, incident),
  ])

  return c7IncidentIssuePayload({
    incident,
    processInstance,
    processDefinition,
    ...failure,
    engine: { baseUrl, cockpitUrl, provider },
    repository,
  })
}

/**
 * A draft of an engine's open incident: Camunda 7's from its REST API, a cluster's through the
 * engine contract (#841 M4), its failed read with the contract's failure as its code.
 */
export function registerIncidentIssueTools(
  register: EngineToolRegistrar,
  config: IncidentIssueConfig,
) {
  register({
    name: ENGINE_FORMAT_INCIDENT_ISSUE,
    category: "incidents",
    description:
      "Build a structured, tracker-agnostic ticket draft (title, markdown body, labels) from an open incident. " +
      "Does NOT file anything: present the draft in the chat for review and reuse; the user decides where it goes " +
      "(their issue tracker via whatever integration is available, the prefilled GitHub URL of the configured repository, or copy-paste).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: EVERY_DIALECT,
    inputSchema: { ...formatIncidentIssueInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      const repository = config.repository ?? null
      if ("client" in engine) return c7IncidentIssue(engine, args.incidentId, repository)
      return clusterIncidentIssue(engine, args.incidentId, repository).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  })
}

const incidentIssuePromptSchema = z.object({
  incidentId: z.string().describe("The ID of the engine incident to draft a ticket for"),
})

/** The draft is the deliverable; filing happens only on the user's explicit request, never by this server. */
export function registerIncidentIssuePrompt(server: ModuleServer, config: IncidentIssueConfig) {
  server.registerPrompt(
    "draft_incident_ticket",
    {
      description:
        "Draft a structured ticket from an engine incident and present it in the chat for review. " +
        "Tracker-agnostic: the user decides where to file it (their issue tracker via any available integration, " +
        "a prefilled GitHub link, or copy-paste). Filing only happens on explicit request.",
      argsSchema: incidentIssuePromptSchema,
    },
    async ({ incidentId }) => {
      const target = config.repository
      const githubClause = target
        ? `If they choose GitHub without naming a repository, default to \`${target}\`; without any GitHub integration, offer \`prefilledUrl\` as a one-click link (\`[Create issue on GitHub](<prefilledUrl>)\`).`
        : "If they choose GitHub, ask which `owner/repo` should receive it."
      const text = [
        `You will draft a ticket for engine incident \`${incidentId}\`.`,
        "",
        "Steps:",
        `1. Call the \`engine_format_incident_issue\` tool with \`incidentId="${incidentId}"\`.`,
        "2. Present the draft to the user in the chat: the title, the full markdown body, and the labels. The draft is the deliverable: it must be reviewable and reusable as-is (copy-paste into any tracker).",
        "3. Ask the user whether and where it should be filed. Do NOT file it anywhere on your own.",
        `4. Only if the user names a destination, use whatever matching capability is exposed to you (a GitHub MCP server / connector, a Jira or other tracker integration, or a CLI tool); do NOT insist on a specific tool name. ${githubClause}`,
        "5. After filing, confirm to the user with the link/id of the created ticket.",
        "",
        "Do NOT modify the title or body: they follow the bug-report structure. Only set additional fields (e.g. assignees) if the user explicitly asks.",
      ].join("\n")

      return {
        messages: [
          {
            role: "user" as const,
            content: { type: "text" as const, text },
          },
        ],
      }
    },
  )
}

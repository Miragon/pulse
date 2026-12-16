import type { VersionSummary } from "@miragon/pulse-engine-core"

export type VersionRuns = Pick<VersionSummary, "definition" | "running" | "withIncident">

/**
 * Node test aids, never bundled: the recording `ModuleServer` a module's tests register on, and the
 * check of a page's recording against the tools its servers listed (`recordingFindings`, a call
 * against one tool `toolCallFindings`). The brand gates and the product glossary every widget
 * package checks its catalogs against are `@miragon/pulse-ui/testing`.
 */
export {
  recordingModuleServer,
  testServerContext,
  type RecordedConfig,
  type RecordedPromptResult,
  type RecordedResource,
  type RecordedToolResult,
  type RecordingModuleServer,
  type Registration,
} from "./module-server.js"
export { recordingFindings, type RecordingFindingsOptions } from "./recording-findings.js"
export { toolCallFindings } from "./tool-call-findings.js"

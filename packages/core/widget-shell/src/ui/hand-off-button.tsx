import { useLocale, type LucideIcon } from "@miragon/pulse-ui"
import {
  Braces,
  Bug,
  ClipboardList,
  FileSearch,
  ListChecks,
  ListOrdered,
  Route,
  ScanSearch,
  Stethoscope,
  Timer,
  Workflow,
  Wrench,
} from "lucide-react"
import { AskAiButton, type AskAiSize, type AskAiVariant } from "./ask-ai-button.js"
import type { AskAiPrompt } from "./ask-ai-prompt.js"
import { kitLabels } from "./kit-labels.js"

/** One icon per function, no icon for two (CI U4: never a sparkle); labels are the kit's `handOff`. */
export const HAND_OFF_ACTIONS = {
  assess: ListChecks,
  findCause: ScanSearch,
  explainError: FileSearch,
  planFix: Wrench,
  draftTicket: ClipboardList,
  explainTimeline: Route,
  explainDuration: Timer,
  checkVariables: Braces,
  explainDiagram: Workflow,
  checkHealth: Stethoscope,
  analyzeFailures: Bug,
  prioritize: ListOrdered,
} as const satisfies Record<string, LucideIcon>

export type HandOffAction = keyof typeof HAND_OFF_ACTIONS

/**
 * `title` overrides name and tooltip when a row needs its subject in them; `about` names that
 * subject where the same button shows in every row, after the action's own words ("Find the cause
 * (Instance ORD-1)"), so an icon button's name tells the rows apart; `variant="toolbar"` puts it in
 * a view's bar beside the other toolbar buttons; `size="xs"` is a table row's 24 px button, so the
 * row keeps its height.
 */
export function HandOffButton({
  action,
  prompt,
  variant = "subtle",
  size,
  title,
  about,
}: {
  action: HandOffAction
  prompt: AskAiPrompt | null
  variant?: AskAiVariant
  size?: AskAiSize
  title?: string
  /** What the button acts on, as its row names it. */
  about?: string
}) {
  const labels = kitLabels(useLocale())
  const label = labels.handOff[action]
  return (
    <AskAiButton
      icon={HAND_OFF_ACTIONS[action]}
      label={label}
      prompt={prompt}
      variant={variant}
      size={size}
      title={title ?? (about === undefined ? undefined : labels.about(label, about))}
    />
  )
}

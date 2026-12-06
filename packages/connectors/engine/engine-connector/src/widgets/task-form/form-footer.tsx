import { Alert, AlertDescription, Button, Icon } from "@miragon/pulse-ui"
import { Plus } from "lucide-react"

import { useT } from "../../messages/use-t.js"
import type { CompleteTaskAction } from "../lib/complete-task.js"
import { WriteError } from "../lib/write-error.js"

function CompleteButton({
  action,
  taskId,
  onComplete,
}: {
  action: CompleteTaskAction
  taskId: string
  onComplete: () => void
}) {
  const t = useT()
  if (!action.allowed) return null
  const pending = action.pending(taskId)
  return (
    <Button type="button" size="sm" disabled={pending} onClick={onComplete}>
      {pending ? t("taskForm.completing") : t("taskForm.complete")}
    </Button>
  )
}

/** The form's actions: a variable to add by hand, then Cancel and Complete. */
export function FormActions({
  action,
  taskId,
  onAdd,
  onCancel,
  onComplete,
}: {
  action: CompleteTaskAction
  taskId: string
  onAdd: () => void
  onCancel?: () => void
  onComplete: () => void
}) {
  const t = useT()
  return (
    <div className="flex items-center justify-between gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
        <Icon icon={Plus} />
        {t("taskForm.addVariable")}
      </Button>
      <div className="flex items-center gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("taskForm.cancel")}
          </Button>
        )}
        <CompleteButton action={action} taskId={taskId} onComplete={onComplete} />
      </div>
    </div>
  )
}

/** What the last send came to; an entry the form refused says so at its own control. */
export interface FormOutcomeProps {
  /**
   * A delegated task went back to its owner and stays open: never shown as completed. Its toast
   * says so aloud, so the note stays on screen only, no second live region.
   */
  resolvedTo: { owner: string | null } | null
  /** The engine's answer, apart from the form's own check: worded, its text under "Details". */
  writeError: Error | null
  /** The completion's toast said its failure aloud already (`errorSaid`). */
  writeErrorSaid: boolean
}

/** What the last send came to: the task back with its owner, or the engine's error. */
export function FormOutcome({ resolvedTo, writeError, writeErrorSaid }: FormOutcomeProps) {
  const t = useT()
  return (
    <>
      {resolvedTo && (
        <Alert role="none">
          <AlertDescription>
            {t("taskForm.resolved", { owner: resolvedTo.owner ?? "—" })}
          </AlertDescription>
        </Alert>
      )}
      <WriteError error={writeError} said={writeErrorSaid} />
    </>
  )
}

import { type RefObject, useRef, useState } from "react"
import { Field, Textarea, useResetOnChange } from "@miragon/pulse-ui"

import { useT } from "../../messages/use-t.js"
import { ConfirmDialog } from "@miragon/pulse-widget-shell/widgets"
import type { ActionConfirmation, EngineAction } from "./engine-action.js"

/**
 * The reason a write asks for in its dialog: a blank one is said at its field, which takes the
 * focus, and the write waits; any other goes with the write, trimmed.
 */
function useReason(asked: unknown, field: RefObject<HTMLTextAreaElement | null>) {
  const [text, setText] = useState("")
  const [blank, setBlank] = useState(false)
  useResetOnChange(asked, () => {
    setText("")
    setBlank(false)
  })
  return {
    text,
    blank,
    change: (next: string) => {
      setText(next)
      if (next.trim() !== "") setBlank(false)
    },
    /** The reason the write takes, or undefined after saying a blank one at its field. */
    given: (): string | undefined => {
      if (text.trim() !== "") return text.trim()
      setBlank(true)
      field.current?.focus()
      return undefined
    },
  }
}

/** The field of a write's reason, its error said once it was left blank at a confirm. */
function ReasonField({
  spec,
  reason,
  field,
  pending,
}: {
  spec: NonNullable<ActionConfirmation["reason"]>
  reason: ReturnType<typeof useReason>
  field: RefObject<HTMLTextAreaElement | null>
  pending: boolean
}) {
  return (
    <Field label={spec.label} hint={spec.hint} error={reason.blank ? spec.required : undefined}>
      <Textarea
        ref={field}
        rows={2}
        maxLength={500}
        value={reason.text}
        disabled={pending}
        onChange={(event) => reason.change(event.target.value)}
      />
    </Field>
  )
}

/** Stays open while pending and shows the failure; closes on success. */
export function EngineActionDialog<TArgs, TResult>({
  action,
}: {
  action: EngineAction<TArgs, TResult>
}) {
  const t = useT()
  const current = action.confirmation
  // Keeps its last content through the exit animation instead of flashing empty.
  const [shown, setShown] = useState(current)
  if (current !== null && current !== shown) setShown(current)
  const view = current ?? shown
  const field = useRef<HTMLTextAreaElement>(null)
  const reason = useReason(current, field)
  if (!view) return null
  const { spec } = view
  const pending = action.pending(view.target)
  const confirm = () => {
    if (spec.reason === undefined) return action.confirm()
    const given = reason.given()
    if (given !== undefined) action.confirm({ reason: given })
  }
  return (
    <ConfirmDialog
      open={current !== null}
      onOpenChange={(open) => {
        if (!open) action.dismiss()
      }}
      title={spec.title}
      description={spec.description}
      target={spec.target}
      confirmLabel={spec.confirmLabel}
      keepLabel={spec.keepLabel}
      pendingLabel={t("confirmDialog.working")}
      destructive={spec.destructive}
      pending={pending}
      error={action.error(view.target)}
      onConfirm={confirm}
    >
      {spec.reason && (
        <ReasonField spec={spec.reason} reason={reason} field={field} pending={pending} />
      )}
    </ConfirmDialog>
  )
}

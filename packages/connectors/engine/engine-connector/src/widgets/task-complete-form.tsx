import { useLayoutEffect, useRef, useState, type RefObject } from "react"
import { QueryFallback, TableSkeleton, useToolQuery } from "@miragon/pulse-widget-shell/widgets"

import { useT } from "../messages/use-t.js"
import type { TaskFormSchema } from "../view-models.js"
import type { CompleteTaskAction } from "./lib/complete-task.js"
import { isEnterToSend } from "./lib/enter-sends.js"
import { writeFeedback } from "./lib/write-feedback.js"
import { FormActions, FormOutcome } from "./task-form/form-footer.js"
import { ManualEntries } from "./task-form/manual-entries.js"
import { SchemaFields } from "./task-form/schema-fields.js"
import {
  collectVariables,
  type FormErrors,
  initialFieldValues,
  type ManualEntry,
} from "./task-form/values.js"

interface TaskCompleteFormProps {
  taskId: string
  // Name, else id.
  taskName: string
  // Both the form fetch and the complete call target the viewed engine, not the session default.
  engine?: string
  formSchema?: TaskFormSchema | null
  action: CompleteTaskAction
  onCompleted?: () => void
  onCancel?: () => void
}

export function TaskCompleteForm({
  taskId,
  taskName,
  engine,
  formSchema,
  action,
  onCompleted,
  onCancel,
}: TaskCompleteFormProps) {
  const t = useT()
  const fetchedSchema = useToolQuery<TaskFormSchema>(
    ["engine", "task-form", engine ?? null, taskId],
    "engine_get_task_form",
    { taskId, engine },
    { enabled: !formSchema },
  )

  const schema = formSchema ?? fetchedSchema.data ?? null

  if (!schema) {
    return (
      <QueryFallback
        isError={fetchedSchema.isError}
        error={fetchedSchema.error}
        onRetry={() => void fetchedSchema.refetch()}
        errorTitle={t("taskForm.loadError")}
        loadingText={t("taskForm.loading")}
        skeleton={<TableSkeleton />}
      />
    )
  }

  return (
    <TaskCompleteFormBody
      taskId={taskId}
      taskName={taskName}
      engine={engine}
      schema={schema}
      action={action}
      onCompleted={onCompleted}
      onCancel={onCancel}
    />
  )
}

type BodyProps = Omit<TaskCompleteFormProps, "formSchema"> & { schema: TaskFormSchema }

const NO_ERRORS: FormErrors = { fields: {}, entries: {} }

/** What a field, an entry or its radio group's checked segment takes focus by. */
function focusFirstInvalid(form: HTMLElement | null): void {
  const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]')
  const target =
    invalid?.getAttribute("role") === "radiogroup"
      ? invalid.querySelector<HTMLElement>('[tabindex="0"]')
      : invalid
  target?.focus()
}

/**
 * What the form refuses, each at its own control (F111, #696): a send that refuses an entry moves
 * focus to the first one it marks, whose label, value and error a screen reader then reads; a
 * changed entry drops its error until the next send checks it again.
 */
function useFormErrors(form: RefObject<HTMLElement | null>) {
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS)
  const refused = useRef(false)
  useLayoutEffect(() => {
    if (!refused.current) return
    refused.current = false
    focusFirstInvalid(form.current)
  }, [errors, form])
  return {
    errors,
    refuse: (next: FormErrors) => {
      refused.current = true
      setErrors(next)
    },
    clear: () => setErrors(NO_ERRORS),
    clearField: (name: string) => setErrors((e) => ({ ...e, fields: { ...e.fields, [name]: "" } })),
    clearEntry: (id: string) => setErrors((e) => ({ ...e, entries: { ...e.entries, [id]: {} } })),
  }
}

/**
 * The form's state: the fields' values, the variables added by hand, and what the last send came
 * to. A send checks every entry first and sends nothing the form cannot take.
 */
function useTaskForm(
  { taskId, taskName, engine, schema, action, onCompleted }: BodyProps,
  form: RefObject<HTMLElement | null>,
) {
  const t = useT()
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    initialFieldValues(schema),
  )
  const [manualEntries, setManualEntries] = useState<ManualEntry[]>([])
  const errors = useFormErrors(form)
  // The engine's answer, apart from the form's own check: worded, its text under "Details".
  const [writeError, setWriteError] = useState<Error | null>(null)
  // A delegated task went back to its owner and stays open: never shown as completed.
  const [resolvedTo, setResolvedTo] = useState<{ owner: string | null } | null>(null)

  function complete() {
    setWriteError(null)
    setResolvedTo(null)
    const collected = collectVariables(t, schema, fieldValues, manualEntries)
    if (collected.errors !== null) {
      errors.refuse(collected.errors)
      return
    }
    errors.clear()
    // A completion opens the next task, a resolve shows the owner as assignee again.
    action.run(
      { taskId, variables: collected.variables, engine },
      {
        feedback: writeFeedback.completeTask(t, taskName),
        onSuccess: (result) => {
          if (result?.outcome === "resolved") {
            setResolvedTo({ owner: result.assignee ?? null })
            return
          }
          onCompleted?.()
        },
        onError: (error) => setWriteError(error),
      },
    )
  }

  const entries = {
    list: manualEntries,
    add: () =>
      setManualEntries((prev) => [
        ...prev,
        { id: crypto.randomUUID(), name: "", value: "", type: "String" },
      ]),
    change: (updated: ManualEntry) => {
      errors.clearEntry(updated.id)
      setManualEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
    },
    remove: (id: string) => setManualEntries((prev) => prev.filter((e) => e.id !== id)),
  }
  const setField = (name: string, value: string) => {
    errors.clearField(name)
    setFieldValues((prev) => ({ ...prev, [name]: value }))
  }
  const outcome = { resolvedTo, writeError, writeErrorSaid: action.errorSaid(taskId) }
  return { fieldValues, setField, entries, errors: errors.errors, outcome, complete }
}

/** Why the form shows nothing to fill in: the task's own form lives elsewhere, or it has none. */
function NoFieldsNote({ schema }: { schema: TaskFormSchema }) {
  const t = useT()
  return (
    <p className="text-muted-foreground text-dense">
      {schema.formKey || schema.formRef
        ? t("taskForm.externalForm", { formKey: schema.formKey ?? schema.formRef ?? "" })
        : t("taskForm.empty")}
    </p>
  )
}

/**
 * The form without a form element, which a host's sandbox may block: Complete sends it, and Enter
 * in an entry does as Complete would, nothing while the completion is pending (`isEnterToSend`).
 */
function TaskCompleteFormBody(props: BodyProps) {
  const { schema, action, taskId } = props
  const t = useT()
  const formElement = useRef<HTMLDivElement>(null)
  const form = useTaskForm(props, formElement)
  const completesOnEnter = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!isEnterToSend(event) || action.pending(taskId)) return
    event.preventDefault()
    form.complete()
  }
  return (
    <div ref={formElement} className="flex flex-col gap-3" onKeyDown={completesOnEnter}>
      {schema.fields.length === 0 && form.entries.list.length === 0 && (
        <NoFieldsNote schema={schema} />
      )}
      {schema.valuesUnread && (
        <p className="text-muted-foreground text-dense">{t("taskForm.valuesUnread")}</p>
      )}
      <SchemaFields
        schema={schema}
        values={form.fieldValues}
        errors={form.errors.fields}
        onChange={form.setField}
      />
      <ManualEntries
        entries={form.entries.list}
        errors={form.errors.entries}
        onChange={form.entries.change}
        onRemove={form.entries.remove}
      />
      <FormActions
        action={props.action}
        taskId={props.taskId}
        onAdd={form.entries.add}
        onCancel={props.onCancel}
        onComplete={form.complete}
      />
      <FormOutcome {...form.outcome} />
    </div>
  )
}

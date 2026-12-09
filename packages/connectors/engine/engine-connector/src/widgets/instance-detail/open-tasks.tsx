import { useMemo, useState } from "react"
import { Button, Card, CardContent } from "@miragon/pulse-ui"

import type { OpenUserTask } from "../../view-models.js"
import type { TaskCompletion } from "../../lib/shared/task-completion.js"
import type { CompleteTaskAction, CompleteTaskArgs } from "../lib/complete-task.js"
import { useEngineAction } from "../lib/engine-action.js"
import { TaskCompleteForm } from "../task-complete-form.js"
import { useT } from "../../messages/use-t.js"

/** The done mark bridges until the refetched `openTasks` arrive; a delegated task resolves back to its owner and stays. */
export function useOpenTasks(
  openTasks: OpenUserTask[] | undefined,
  available: boolean,
  engine: string,
) {
  const complete = useEngineAction<CompleteTaskArgs, TaskCompletion>({
    tool: "engine_complete_task",
    engine,
    target: (args) => args.taskId,
    resetOn: openTasks,
    available,
  })
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null)
  const done = complete.done

  const visibleTasks = useMemo<OpenUserTask[]>(
    () =>
      (openTasks ?? []).filter((task) => {
        // A task without an id, or a read-only engine's (a Camunda 8 cluster's), completes nowhere
        // here, so it stays.
        const completion = task.id === null ? undefined : done.get(task.id)
        return completion === undefined || completion.result?.outcome === "resolved"
      }),
    [openTasks, done],
  )

  const onToggleTask = (taskId: string) => setActiveTaskId(activeTaskId === taskId ? null : taskId)
  const onTaskCompleted = () => setActiveTaskId(null)

  return { complete, visibleTasks, activeTaskId, onToggleTask, onTaskCompleted }
}

/** What opens and closes a task's form, named by its task, its own words first (F112). */
function TaskToggle({
  task,
  expanded,
  onToggle,
}: {
  task: string
  expanded: boolean
  onToggle: () => void
}) {
  const t = useT()
  const words = expanded ? t("instanceDetail.close") : t("instanceDetail.complete")
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={expanded}
      aria-label={t("rowAction.of", { action: words, row: task })}
      onClick={onToggle}
    >
      {words}
    </Button>
  )
}

function OpenTaskCard({
  task,
  engine,
  complete,
  canComplete,
  expanded,
  onToggle,
  onCompleted,
}: {
  task: OpenUserTask
  engine?: string
  complete: CompleteTaskAction
  canComplete: boolean
  expanded: boolean
  onToggle: () => void
  onCompleted: () => void
}) {
  const t = useT()
  // A task completes only where the engine takes writes (never a Camunda 8 cluster, whose writes
  // stop at an incident's retry) and it has an id; else it offers no form.
  const taskId = canComplete ? task.id : null
  return (
    // An item of the open tasks: after a completion, focus goes to the next one's (`write-focus.ts`).
    <Card data-write-item="" className="gap-0 py-0 shadow-none">
      <CardContent className="p-gutter">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <div className="font-semibold">{task.name ?? task.taskDefinitionKey}</div>
            <div className="text-muted-foreground text-small font-mono">
              {task.taskDefinitionKey}
              {task.assignee && <> · {t("instanceDetail.assignee", { name: task.assignee })}</>}
              {!task.assignee && <> · {t("instanceDetail.unassigned")}</>}
            </div>
          </div>
          {taskId !== null && (
            <TaskToggle
              task={task.name ?? task.taskDefinitionKey}
              expanded={expanded}
              onToggle={onToggle}
            />
          )}
        </div>
        {taskId !== null && expanded && (
          <div className="mt-gutter pt-gutter border-t">
            <TaskCompleteForm
              taskId={taskId}
              taskName={task.name ?? taskId}
              engine={engine}
              formSchema={task.formSchema}
              action={complete}
              onCompleted={onCompleted}
              onCancel={onToggle}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function OpenTasksTab({
  openTasks,
  visibleTasks,
  engineId,
  complete,
  activeTaskId,
  onToggleTask,
  onTaskCompleted,
}: {
  openTasks: OpenUserTask[]
  visibleTasks: OpenUserTask[]
  engineId?: string
  complete: CompleteTaskAction
  activeTaskId: string | null
  onToggleTask: (taskId: string) => void
  onTaskCompleted: () => void
}) {
  const t = useT()
  const canComplete = complete.allowed
  if (visibleTasks.length === 0) {
    return (
      <p className="text-muted-foreground text-dense">
        {(openTasks ?? []).length > 0
          ? t("instanceDetail.tasksAllCompleted")
          : t("instanceDetail.noOpenTasks")}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {visibleTasks.map((task, index) => (
        <OpenTaskCard
          // A task without an id: its element and place keep it apart.
          key={task.id ?? `${task.taskDefinitionKey}:${String(index)}`}
          task={task}
          engine={engineId}
          complete={complete}
          canComplete={canComplete}
          expanded={task.id !== null && activeTaskId === task.id}
          onToggle={() => {
            if (task.id !== null) onToggleTask(task.id)
          }}
          onCompleted={onTaskCompleted}
        />
      ))}
    </div>
  )
}

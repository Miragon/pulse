import { useRef } from "react"
import { Button, TableEmptyState, Td } from "@miragon/pulse-ui"
import { ListTable } from "@miragon/pulse-widget-shell/widgets"

import type { ActivityTree, EngineDialect, VariableValue } from "../view-models.js"
import { useT } from "../messages/use-t.js"
import { useClusterVariableWriter } from "./cluster-variables.js"
import { isEditableVariable } from "./lib/coerce-value.js"
import { useEngineAction } from "./lib/engine-action.js"
import { EngineActionDialog } from "./lib/engine-action-dialog.js"
import {
  type SetVariableArgs,
  typedVariableWriter,
  useVariableEdit,
  VariableEditor,
  type VariableEditProps,
  type VariableWriter,
} from "./variable-editor.js"

function prettyJson(serialized: string): string {
  try {
    return JSON.stringify(JSON.parse(serialized), null, 2)
  } catch {
    return serialized
  }
}

// Omitted, `true`/`false` as the engine writes it.
interface BooleanLabels {
  yes: string
  no: string
}

function formatVariableValue(value: unknown, type?: string, booleans?: BooleanLabels): string {
  if (typeof value === "boolean" && booleans) return value ? booleans.yes : booleans.no
  return valueText(value, type)
}

function valueText(value: unknown, type?: string): string {
  if (value === null || value === undefined) return "—"
  // The feeds read variables serialized: Json/Object values arrive as strings.
  if ((type === "Json" || type === "Object") && typeof value === "string") return prettyJson(value)
  if (type === "Json" || type === "Object" || typeof value === "object") {
    return JSON.stringify(value, null, 2)
  }
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value)
  }
  return JSON.stringify(value)
}

export function ActivityNode({ node, depth = 0 }: { node: ActivityTree; depth?: number }) {
  return (
    <div>
      <div className="py-cell flex items-center gap-2" style={{ paddingLeft: `${depth * 16}px` }}>
        <span className="text-muted-foreground text-small font-mono">{node.activityType}</span>
        <span className="text-dense font-semibold">{node.activityName ?? node.activityId}</span>
      </div>
      {(node.childActivityInstances ?? []).map((child) => (
        <ActivityNode key={child.id} node={child} depth={depth + 1} />
      ))}
    </div>
  )
}

function VariableRow(props: VariableEditProps) {
  const { name, variable, editable } = props
  const t = useT()
  const editButton = useRef<HTMLButtonElement>(null)
  const edit = useVariableEdit(props, editButton)
  return (
    <tr>
      <Td className="text-dense font-mono">{name}</Td>
      <Td className="text-muted-foreground text-small">{variable.type ?? "—"}</Td>
      <Td className="text-small max-w-md font-mono break-words whitespace-pre-wrap">
        {edit.editing ? (
          <VariableEditor name={name} edit={edit} />
        ) : (
          // A cluster's value whose parse would round it (#842 S9) shows as the cluster holds it.
          (variable.json ??
          formatVariableValue(variable.value, variable.type, {
            yes: t("value.yes"),
            no: t("value.no"),
          }))
        )}
        {/* A value the engine cut off (a Camunda 8 cluster's preview): its start, said so. */}
        {variable.truncated && (
          <span className="text-muted-foreground ms-2 font-sans">
            {t("instanceSections.cutOff")}
          </span>
        )}
      </Td>
      {editable && (
        <Td align="right" className="w-16">
          {/* A row's action is xs, so the row keeps the row height (28 px). */}
          {!edit.editing && isEditableVariable(variable) && (
            <Button
              ref={editButton}
              variant="ghost"
              size="xs"
              aria-label={t("instanceSections.editOf", { name })}
              onClick={edit.start}
            >
              {t("instanceSections.edit")}
            </Button>
          )}
        </Td>
      )}
    </tr>
  )
}

/**
 * An instance's own variables, each editable where its engine takes the write: Camunda 7's typed
 * write, or on a Camunda 8 cluster (`dialect` c8) the contract's variable change, which asks first
 * (#842 S9). `businessKey` names the instance in that confirmation.
 */
export function VariablesTable({
  variables,
  instanceId,
  engine,
  readOnly = false,
  dialect,
  businessKey,
}: {
  variables: Record<string, VariableValue>
  instanceId: string
  engine?: string
  readOnly?: boolean
  dialect?: EngineDialect | undefined
  businessKey?: string | null
}) {
  const t = useT()
  const cluster = dialect === "c8"
  // Saved values shadow the shown ones only until the refetch.
  const setVariable = useEngineAction<SetVariableArgs>({
    tool: "engine_set_process_instance_variable",
    engine,
    target: (args) => args.variableName,
    resetOn: variables,
    available: !readOnly && !cluster,
  })
  const clusterWrite = useClusterVariableWriter({
    variables,
    target: { instanceId, businessKey, engine },
    available: !readOnly && cluster,
  })
  const writer = cluster
    ? clusterWrite.writer
    : typedVariableWriter(t, setVariable, { instanceId, engine })
  // No edit column at all: an empty trailing column would read as missing data.
  const entries = Object.entries(variables)

  if (entries.length === 0) {
    return <TableEmptyState>{t("instanceSections.noVariables")}</TableEmptyState>
  }

  return (
    <>
      <VariablesList entries={entries} writer={writer} />
      {cluster && <EngineActionDialog action={clusterWrite.action} />}
    </>
  )
}

/** The variables' table: an edit column only where the write runs. */
function VariablesList({
  entries,
  writer,
}: {
  entries: [string, VariableValue][]
  writer: VariableWriter
}) {
  const t = useT()
  const editable = writer.allowed
  return (
    <ListTable
      ariaLabel={t("instanceSections.variablesTableLabel")}
      columns={[
        { label: t("instanceSections.columnName") },
        { label: t("instanceSections.columnType") },
        { label: t("instanceSections.columnValue") },
        ...(editable
          ? [{ label: t("instanceSections.columnActions"), align: "right" as const, sticky: true }]
          : []),
      ]}
    >
      {entries.map(([name, variable]) => (
        <VariableRow
          key={name}
          name={name}
          variable={writer.shown(name, variable)}
          editable={editable}
          writer={writer}
        />
      ))}
    </ListTable>
  )
}

import {
  Callout,
  EmptyState,
  IconButton,
  plugin,
  read,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Text,
  Toolbar,
  Tree,
  type PanelContext,
  type TreeItem,
} from "orca"
import type { DefinitionRow, EngineList, EngineRow, UserConfigRow } from "../protocol.js"
import { GoToInstance } from "./go-to-instance.js"
import { LoginForm } from "./login-form.js"
import { PanelState } from "./panel-state.js"
import { PromptCard } from "./prompt-card.js"
import { Boards, Models } from "./workspace-files.js"

const NOTHING_VISIBLE =
  "No process definitions deployed, or you may not have permission to see them."

class EnginesTree {
  static items(engines: readonly EngineRow[]): TreeItem[] {
    return engines.map((engine) => ({
      key: `engine|${engine.name}`,
      label: engine.active ? `${engine.name} (active)` : engine.name,
      description: engine.description,
      icon: engine.problem === undefined ? (engine.writable ? "edit" : "database") : "warning",
      children: EnginesTree.children(engine),
    }))
  }

  static select(key: string): void {
    set(PanelState.selected, key)
    const [kind, engine] = key.split("|")
    PanelState.askForLogin(kind === "definition" ? undefined : engine)
  }

  static act(key: string): void {
    const [kind, engine, bpmnProcessId, ...tenant] = key.split("|")
    if (engine === undefined) {
      return
    }
    if (kind === "definition" && bpmnProcessId !== undefined) {
      void plugin.request("views.open", {
        engine,
        view: "definition",
        bpmnProcessId,
        ...(tenant.length === 0 ? {} : { tenantId: tenant.join("|") }),
      })
      return
    }
    if (kind === "engine") {
      void plugin.request("views.open", { engine, view: "engine" })
      return
    }
    EnginesTree.select(key)
  }

  static selection(engines: readonly EngineRow[]): { selected?: string } {
    const selected = read(PanelState.selected)
    if (selected === undefined) {
      return {}
    }
    const keys = engines.flatMap((engine) =>
      engine.definitions.map((definition) => EnginesTree.definitionKey(engine, definition)),
    )
    const inTenant = keys.find((key) => key.startsWith(`${selected}|`))
    return { selected: keys.includes(selected) ? selected : (inTenant ?? selected) }
  }

  static toggle(key: string, open: boolean): void {
    const others = read(PanelState.expanded).filter((candidate) => candidate !== key)
    set(PanelState.expanded, open ? [...others, key] : others)
  }

  private static children(engine: EngineRow): readonly TreeItem[] {
    if (engine.problem !== undefined) {
      return [
        {
          key: `problem|${engine.name}`,
          label: engine.problem.title,
          description: engine.problem.detail,
          icon: "warning",
        },
      ]
    }
    if (engine.definitions.length === 0) {
      return [{ key: `empty|${engine.name}`, label: NOTHING_VISIBLE, icon: "layers" }]
    }
    return engine.definitions.map((definition) => ({
      key: EnginesTree.definitionKey(engine, definition),
      label: definition.label,
      description: definition.description,
      icon: definition.withIncident > 0 ? "error" : "layers",
    }))
  }

  private static definitionKey(engine: EngineRow, definition: DefinitionRow): string {
    const tenant = definition.tenantId === undefined ? "" : `|${definition.tenantId}`
    return `definition|${engine.name}|${definition.bpmnProcessId}${tenant}`
  }
}

export function setup(context: PanelContext): void {
  PanelState.setup(context)
}

function sourceOf(answer: EngineList): string {
  if (answer.userConfig.named) {
    return "CLI config from PULSE_CLI_CONFIG"
  }
  if (answer.projectFile !== "") {
    return answer.projectFile.split("/").slice(-2).join("/")
  }
  return answer.userConfig.present ? "No project file" : "Default engine on localhost"
}

function Header({ answer }: { readonly answer: EngineList }) {
  const shown = sourceOf(answer)
  return (
    <Toolbar label="Engines">
      <Text muted size="xs">
        {shown}
      </Text>
      <IconButton
        icon="refresh"
        label="Refresh"
        onPress={() => void Promise.all([PanelState.load(), PanelState.loadFiles()])}
      />
      <IconButton
        icon="settings"
        label="Configure engines"
        onPress={() => void plugin.request("engines.configure")}
      />
    </Toolbar>
  )
}

function CliConfig({ config }: { readonly config: UserConfigRow }) {
  return (
    <Row gap="sm" align="center" justify="between">
      <Text muted size="xs">
        {config.present ? `CLI config: ${config.path}` : `No CLI config at ${config.path}`}
      </Text>
      {config.openable ? (
        <IconButton
          icon="file"
          label="Open your CLI config"
          onPress={() => void plugin.request("engines.openUserConfig")}
        />
      ) : null}
    </Row>
  )
}

function ActiveEngine({ engines }: { readonly engines: readonly EngineRow[] }) {
  if (engines.length < 2) {
    return null
  }
  const active = engines.find((engine) => engine.active)?.name ?? ""
  return (
    <Select
      label="Active engine"
      value={active}
      options={engines.map((engine) => ({ value: engine.name, label: engine.name }))}
      onChange={(engine) => void plugin.request("engines.activate", { engine })}
    />
  )
}

export default function Panel() {
  PanelState.reportVisibility()
  const answer = read(PanelState.list)
  if (answer === undefined) {
    return <Spinner label="Loading engines" />
  }
  const login = read(PanelState.login)
  const active = answer.engines.find((engine) => engine.active)
  return (
    <Stack gap="sm">
      <Header answer={answer} />
      <CliConfig config={answer.userConfig} />
      {read(PanelState.prompts).map((prompt) => (
        <PromptCard key={prompt.id} prompt={prompt} />
      ))}
      {read(PanelState.notices).map((notice, index) => (
        <Callout key={`${index}|${notice.text}`} tone={notice.tone} title={notice.text} />
      ))}
      {answer.problems.map((problem) => (
        <Callout key={problem.text} tone={problem.tone} title={problem.text} />
      ))}
      <ActiveEngine engines={answer.engines} />
      {active === undefined ? null : <GoToInstance engine={active.name} />}
      {answer.engines.length === 0 ? (
        <EmptyState
          icon="database"
          title="No engines"
          description="Configure engines in a .pulse.json or your CLI config."
        />
      ) : (
        <Tree
          label="Engines"
          items={EnginesTree.items(answer.engines)}
          {...EnginesTree.selection(answer.engines)}
          expanded={read(PanelState.expanded)}
          onToggle={({ key, expanded }) => {
            EnginesTree.toggle(key, expanded)
          }}
          onSelect={({ key }) => {
            EnginesTree.select(key)
          }}
          onAction={({ key }) => {
            EnginesTree.act(key)
          }}
        />
      )}
      {login === undefined ? null : <LoginForm current={login} />}
      {active === undefined ? null : <Models engine={active.name} />}
      <Boards />
    </Stack>
  )
}

import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import { BpmnProcessId, DefinitionId, InstanceId, TenantId } from "@miragon/pulse-engine-core"
import {
  DefinitionPanel,
  EnginePanel,
  InstancePanel,
  MigrationPanel,
  type BoundPanel,
  type DefinitionTarget,
  type LocalModel,
  type MigrationTarget,
} from "@miragon/pulse-runtime-view/core"
import type { SessionFactory } from "@miragon/pulse-runtime-view/host-kit"
import type { ViewSpec } from "../protocol.js"

type PanelFactory = SessionFactory<BoundPanel>
type DefinitionSpec = Extract<ViewSpec, { view: "definition" }>

export class PanelFactories {
  static async of(
    spec: ViewSpec,
    migration: MigrationTarget | undefined,
  ): Promise<PanelFactory | string> {
    switch (spec.view) {
      case "engine":
        return (context) => new EnginePanel(context)
      case "instance":
        return (context) => new InstancePanel(context, InstanceId(spec.instanceId))
      case "definition":
        return (context) => new DefinitionPanel(context, PanelFactories.definitionTarget(spec))
      case "migration":
        return migration === undefined
          ? "This migration is no longer open. Start it again from the process definition."
          : (context) => new MigrationPanel(context, migration)
      case "model":
        return PanelFactories.model(spec.bpmnProcessId, spec.modelPath)
    }
  }

  static async localModel(modelPath: string): Promise<LocalModel | undefined> {
    const xml = await readFile(modelPath, "utf8").catch(() => undefined)
    return xml === undefined ? undefined : { fileName: basename(modelPath), xml }
  }

  private static async model(
    bpmnProcessId: string,
    modelPath: string,
  ): Promise<PanelFactory | string> {
    const localModel = await PanelFactories.localModel(modelPath)
    if (localModel === undefined) {
      return `Pulse can't read ${modelPath}.`
    }
    return (context) =>
      new DefinitionPanel(context, { bpmnProcessId: BpmnProcessId(bpmnProcessId), localModel })
  }

  private static definitionTarget(spec: DefinitionSpec): DefinitionTarget {
    return {
      bpmnProcessId: BpmnProcessId(spec.bpmnProcessId),
      ...(spec.tenantId === undefined ? {} : { tenantId: TenantId(spec.tenantId) }),
      ...(spec.definitionId === undefined ? {} : { definitionId: DefinitionId(spec.definitionId) }),
      ...(spec.filter === undefined ? {} : { filter: spec.filter }),
    }
  }
}

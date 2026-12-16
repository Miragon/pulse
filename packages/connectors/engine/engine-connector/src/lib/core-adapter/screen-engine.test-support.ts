/**
 * The screens of a recorded screen engine (c7-core's `C7_SCREEN_ENGINE`, c8-core's
 * `C8_SCREEN_ENGINE`), read for their recording scripts (c7-screen-engine.record.test.ts and
 * c8-screen-engine.record.test.ts) from an engine seeded with the conformance kit's world: the
 * engine module's configuration over one profile, the runtime the server resolves for it
 * (`runtimeOf`, a process screen's diagram through the one XML cache) and the screens' builder at
 * one instant, each screen as the numbers tests build it over the recording (the engine connector's
 * src/data/screens/screen-data.numbers.test.ts, the adapters' test/c7-screen-numbers.test.ts and
 * test/c8-screen-numbers.test.ts with their finders'). So the recording holds every answer those
 * tests ask, and the screens they must give.
 */

import { BpmnProcessId, DefinitionId, InstanceId } from "@miragon/pulse-engine-core"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import {
  EngineScreen,
  Finder,
  InstanceList,
  InstanceScreen,
  ProcessScreen,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import { diagramXmlOf } from "../engine/diagram-xml.js"
import { runtimeOf } from "../engine/engine-runtime.js"
import { type RuntimeEngine, resolveRuntimeEngine } from "../engine/resolve-engine.js"
import { engineConfigSchema, engineModule } from "../../module.js"
import { createConfiguredEngineRegistry } from "../../plugin.js"

/** The world's instances and versions a screen names, by their ids on the seeded engine. */
export interface ScreenSubjects {
  /** DSP-3001, which waits at its call activity for the incident of the instance it called. */
  readonly dispatch: string
  /** pulse-order's version 1, where an incident stops an instance. */
  readonly olderOrder: string
}

/** The engine the server resolves for `profile`, named `engine`. */
function resolvedOf(engine: string, profile: Record<string, unknown>): RuntimeEngine {
  const config = engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({ profiles: { [engine]: profile } }),
  })
  const registry = createConfiguredEngineRegistry(engineConfigSchema.parse(config))
  return resolveRuntimeEngine(engine, registry)
}

/** The one instance DSP-3001's call activity started, as its screen names it. */
function calledOf(dispatch: InstanceScreenData): string {
  const called = dispatch.calls.flatMap((call) => ("instances" in call ? call.instances : []))
  const [only, ...more] = called
  if (only === undefined || more.length > 0) {
    throw new Error(`DSP-3001 called ${String(called.length)} instances, not one`)
  }
  return only.id
}

/**
 * Every screen of the recording on the engine `profile` names, read at `asOf`: the engine screen,
 * DSP-3001's and its called instance's, pulse-order's at its latest version and at its version 1,
 * pulse-dispatch's, the first page of every instance of pulse-order's version 1, and what the
 * finder finds by ORD-1003 and by the called instance's id.
 */
export async function readScreens(
  engine: string,
  profile: Record<string, unknown>,
  subjects: ScreenSubjects,
  asOf: Date,
) {
  const resolved = resolvedOf(engine, profile)
  const runtime = runtimeOf(resolved)
  const at = () => asOf
  const instanceOf = async (id: string) => {
    const model = await InstanceScreen.read(engine, InstanceId(id), runtime, at)
    if (model === undefined) throw new Error(`no instance screen of ${id}`)
    return ScreenJson.instance(model)
  }
  const processOf = async (bpmnProcessId: string, definitionId?: string) => {
    const reads = {
      listVersions: runtime.listVersions.bind(runtime),
      getElementStatistics: runtime.getElementStatistics.bind(runtime),
      getCalledProcesses: runtime.getCalledProcesses.bind(runtime),
      getDiagramXml: async (id: DefinitionId) => (await diagramXmlOf(resolved, id)) ?? undefined,
    }
    const request = {
      bpmnProcessId: BpmnProcessId(bpmnProcessId),
      tenantId: null,
      ...(definitionId === undefined ? {} : { definitionId: DefinitionId(definitionId) }),
    }
    const model = await ProcessScreen.read(engine, request, reads, at)
    if (model === undefined) throw new Error(`no process screen of ${bpmnProcessId}`)
    return ScreenJson.process(model)
  }
  const findOf = async (text: string) =>
    ScreenJson.find(await Finder.read(engine, text, runtime, at))
  const instance = await instanceOf(subjects.dispatch)
  const called = calledOf(instance)
  const list = {
    definitionId: DefinitionId(subjects.olderOrder),
    filter: { scope: "all" },
  } as const
  return {
    engine: ScreenJson.engine(await EngineScreen.read(engine, runtime, at)),
    instance,
    calledInstance: await instanceOf(called),
    process: await processOf("pulse-order"),
    olderVersion: await processOf("pulse-order", subjects.olderOrder),
    callingProcess: await processOf("pulse-dispatch"),
    instanceList: ScreenJson.instanceList(await InstanceList.read(engine, list, runtime, at)),
    find: await findOf("ORD-1003"),
    findById: await findOf(called),
  }
}

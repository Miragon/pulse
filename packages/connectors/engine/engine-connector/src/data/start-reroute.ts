/**
 * Where `engine_open_cockpit` opens a start view whose route's mark does not serve the engine's
 * dialect (`START_REROUTED`): at another route's view, which then starts (`buildCockpitStart`).
 * A Camunda 8 cluster's incident (#767 C7) opens at the instance that holds it, the incident in
 * focus, as a drill that knows the instance opens it (`incidentPlaceOf` of the widgets): the
 * contract names the instance of an open incident (C6's `getIncident`), and a cluster never copies
 * an incident to a caller, so that instance holds it. An incident the cluster does not hold open
 * (unknown, resolved, or of a version it no longer answers) is refused with the incident text
 * feed's code (`UNKNOWN_INCIDENT`), never an instance guessed. The runtime the incident was read
 * through opens with the view, so the route it opens reads through it too and the call reads the
 * cluster's version once.
 */

import { IncidentId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine, RuntimeEngine } from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import type { CockpitView } from "../view-models.js"
import { reroutedOn, routeServes, type START_REROUTED } from "../view-models.dialects.js"

type ViewOf<S extends CockpitView["section"]> = Extract<CockpitView, { section: S }>

/** The view a start opens at, and the runtime the call read it through where it read one. */
export interface OpenedView {
  readonly view: CockpitView
  readonly runtime?: ProcessRuntime
}

/** The refusal of an incident the cluster does not hold open: no retry changes it. */
class UnknownIncidentError extends Error {
  readonly code = "UNKNOWN_INCIDENT" as const

  constructor(incidentId: string, engineId: string) {
    super(`Incident "${incidentId}" is not open on engine "${engineId}", so no instance holds it.`)
    this.name = "UnknownIncidentError"
  }
}

/**
 * The instance that holds a cluster's open incident `view` names, that incident in focus, and the
 * runtime it was read through.
 */
async function incidentInstanceOf(
  view: ViewOf<"incident-detail">,
  engine: ResolvedContractEngine,
): Promise<OpenedView> {
  const runtime = runtimeOf(engine)
  const incident = await runtime
    .getIncident(IncidentId(view.incidentId))
    .catch((error: unknown) => {
      throw contractToolError(error)
    })
  if (incident === undefined) throw new UnknownIncidentError(view.incidentId, engine.engineId)
  const opened: ViewOf<"instance-detail"> = {
    section: "instance-detail",
    processInstanceId: incident.instanceId,
    incidentId: incident.id,
    ...(view.label === undefined ? {} : { label: view.label }),
  }
  return { view: opened, runtime }
}

/** Where each rerouted route opens, read: one `START_REROUTED` lists fails to compile without. */
const REROUTES: {
  readonly [S in keyof typeof START_REROUTED]: (
    view: ViewOf<S>,
    engine: ResolvedContractEngine,
  ) => Promise<OpenedView>
} = {
  "incident-detail": incidentInstanceOf,
}

/**
 * The view `view` opens at on `engine`: itself where its route's mark serves the engine's dialect
 * or none reroutes it there (its route then refuses the engine), else where `START_REROUTED` sends
 * it, read here, with the runtime it was read through.
 */
export function openedStartView(view: CockpitView, engine: RuntimeEngine): Promise<OpenedView> {
  // A Camunda 7 engine's client: every route's mark serves it.
  if ("client" in engine) return Promise.resolve({ view })
  const { section } = view
  const elsewhere = !routeServes(section, engine.dialect) && reroutedOn(section, engine.dialect)
  if (!elsewhere) return Promise.resolve({ view })
  const reroute = REROUTES[section as keyof typeof REROUTES] as (
    view: CockpitView,
    engine: ResolvedContractEngine,
  ) => Promise<OpenedView>
  return reroute(view, engine)
}

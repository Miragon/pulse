import { screenOf, type Place } from "../src/router/routes.js"

/**
 * The places of the cockpit test/routes.test.ts holds to their addresses both ways: one of each
 * route with each id it needs and takes, and what the page reads back from each address.
 */

export const E = "prod-a"

/**
 * One place of each cockpit route, each id it needs and takes, with the address that names it: the
 * landing (the page's start page), a board and every route of one engine (COCKPIT_ROUTES). The
 * cross-engine overview has no address of its own: the start page replaced it.
 */
export const PLACES: readonly (readonly [Place, string])[] = [
  [{ view: "landing" }, "/app"],
  [{ view: "board", board: "invoices" }, "/app/boards/invoices"],
  [{ view: "overview", engine: E }, "/app/engines/prod-a"],
  // An engine's incidents and a cause: the incident screen narrowed to the engine (#671 S7b).
  [{ view: "incidents", engine: E }, "/app/engines/prod-a/incidents"],
  [
    { view: "cluster-detail", engine: E, activityId: "chargeCard", incidentType: "failedJob" },
    "/app/engines/prod-a/incidents?element=chargeCard&type=failedJob",
  ],
  [
    {
      view: "cluster-detail",
      engine: E,
      activityId: "chargeCard",
      incidentType: "failedJob",
      messageSignature: "Card declined: <n>",
    },
    "/app/engines/prod-a/incidents?element=chargeCard&type=failedJob&signature=Card+declined%3A+%3Cn%3E",
  ],
  [
    { view: "process-detail", engine: E, processDefinitionKey: "invoice" },
    "/app/engines/prod-a/processes/invoice",
  ],
  [
    { view: "process-detail", engine: E, processDefinitionKey: "invoice", focus: "incidents" },
    "/app/engines/prod-a/processes/invoice?scope=incident",
  ],
  // A process in a tenant (F17b): the cockpit's drill names it, the address carries it.
  [
    { view: "process-detail", engine: E, processDefinitionKey: "invoice", tenantId: "north" },
    "/app/engines/prod-a/processes/invoice?tenant=north",
  ],
  [{ view: "process-instances", engine: E }, "/app/engines/prod-a/instances"],
  // The list of a process's instances: the process screen shows it, at the process's own address.
  [
    { view: "process-instances", engine: E, processDefinitionKey: "invoice" },
    "/app/engines/prod-a/processes/invoice",
  ],
  // A process's instances by a business key and variable conditions (#980): the process screen's
  // list keeps them in its query.
  [
    {
      view: "process-instances",
      engine: E,
      processDefinitionKey: "invoice",
      businessKey: "INV-1",
      variables: [{ name: "route", operator: "equals", value: "review" }],
    },
    "/app/engines/prod-a/processes/invoice?key=INV-1&var=route%7Eequals%7Ereview",
  ],
  [
    { view: "instance-detail", engine: E, processInstanceId: "pi-1" },
    "/app/engines/prod-a/instances/pi-1",
  ],
  [
    { view: "history", engine: E, processInstanceId: "pi-1" },
    "/app/engines/prod-a/instances/pi-1?tab=history",
  ],
  // The cockpit names an incident without its instance: the cockpit's query until the page finds it.
  [
    { view: "incident-detail", engine: E, incidentId: "inc-1" },
    "/app/cockpit?view=incident-detail&engine=prod-a&incidentId=inc-1",
  ],
  [{ view: "jobs", engine: E }, "/app/engines/prod-a/jobs"],
  [
    { view: "jobs", engine: E, processDefinitionKey: "invoice", failedOnly: true },
    "/app/engines/prod-a/jobs?process=invoice&failed=true",
  ],
  // A process's jobs in its tenant, where its key is in others too (the jobs in none:
  // test/jobs-tenant-address.test.ts).
  [
    { view: "jobs", engine: E, processDefinitionKey: "invoice", onlyTenant: "north" },
    "/app/engines/prod-a/jobs?process=invoice&tenant=north",
  ],
]

/**
 * The place the page reads back from the address `urlOf` names for `place`: its own, but for a
 * cause, which the page shows as the incident screen narrowed to its engine, at the place of the
 * engine's section Incidents (#671 S7b), the cause in the screen's filter, and for the list of a
 * process's instances, which it shows as the process screen, at the place of the process's view.
 */
export function keptPlace(place: Place): Place {
  if (place.view === "cluster-detail") return { view: "incidents", engine: place.engine }
  const listed = place.view === "process-instances" && screenOf(place) !== undefined
  if (!listed) return place
  // The list's conditions ride in the process screen's query, not in its place.
  const kept = Object.entries(place).filter(([key]) => key !== "businessKey" && key !== "variables")
  return { ...Object.fromEntries(kept), view: "process-detail" }
}

/** The ids of a place, the texts an address must carry as they are. */
const IDS = new Set([
  "engine",
  "board",
  "processDefinitionKey",
  "processInstanceId",
  "incidentId",
  "activityId",
  "incidentType",
  "messageSignature",
  "onlyTenant",
])

/** `place` with each id replaced by what `idOf` makes of it. */
export const withIds = (place: Place, idOf: (id: string) => string): Place =>
  Object.fromEntries(
    Object.entries(place).map(([key, value]) => [
      key,
      IDS.has(key) && typeof value === "string" ? idOf(value) : value,
    ]),
  )

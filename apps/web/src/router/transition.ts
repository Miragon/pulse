/*
 * The cockpit's queries the page still reads though their place has an address of its own, for
 * the transition apps/web/CLAUDE.md names: an address a release replaces stays readable, replaced
 * by the new one in its entry, and leaves one minor version after that release (owner decisions of
 * 2026-11-19 and 2026-12-10).
 */

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/**
 * Whether `/app/cockpit`'s query of `place` is still read though `place` has an address of its
 * own: the jobs of a key in a tenant (`view=jobs&…&processDefinitionKey=<key>&onlyTenant=<id>`),
 * the query the page wrote for the cockpit's drill to them from 0.35.0 to 0.40.0, which the tool
 * refused then. Their address (`?process=<key>&tenant=<id>`) came in 0.41.0, so the query leaves
 * in 0.42.0. The jobs in no tenant had no such query: the page wrote them without their tenant.
 */
export function inTransition(place: Place): boolean {
  return place.view === "jobs" && typeof place.onlyTenant === "string"
}

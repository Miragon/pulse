/**
 * The pages of the web app: the routes of the server that answer with this build's page, one per
 * canonical address of a view (src/router/routes.ts reads and writes them). The build writes them
 * into its `pages.json` (vite.config.ts), which the server reads at boot, so a page it serves is a
 * page the app knows. Every pattern is `/app` or lowercase words and `:params` below it, its first
 * segment none of the server's own routes, so the server takes it as it is.
 *
 * `/app` opens the page's start page (every engine side by side and the server's boards; with one
 * engine and no board that engine), `/app/search` the search for an instance across engines (`?q=`
 * what it searches), `/app/incidents` the open root incidents of every engine by process and cause
 * (its query the screen's filter), `/app/boards/:id` a board and `/app/engines/:engine/…` an
 * engine's views, its `incidents` the incident screen narrowed to it. These addresses are public
 * and stay stable from the first release that ships them: a change keeps the old address readable
 * and replaces it by the new one for the transition period, and the old one leaves one minor
 * version after the release that replaced it. `/app/fleet` and `incidents/cause` left the pages
 * (#671 S10), so the server answers them with 404, as any address under `/app` that names no page.
 * `/app/cockpit` is the address of a place no path names whole (`urlOf`), its query the cockpit's
 * arguments: an id that can be no segment (empty, `.`, `..`), an argument no address carries, an
 * incident until the instance screen finds its instance. So taking it out of the pages needs
 * another home for those first. Its query of a place with an address of its own (every view's
 * address before this scheme) and the engine's `instances?process=…` (the list of a process's
 * instances, which the process screen replaced) left in 0.41.0, its query of the jobs of a key in
 * a tenant, whose address came in 0.41.0, in 0.42.0: the server still serves those pages, and the
 * page reads such an address as one that names no page, or drops the parameter it no longer reads
 * (src/router/routes.ts). The signed-out page, `/app/signed-out`, is a route of the
 * server's own, which serves the same page without a session: no page of the build names it.
 */
export const PAGES = {
  app: "/app",
  search: "/app/search",
  allIncidents: "/app/incidents",
  board: "/app/boards/:id",
  engine: "/app/engines/:engine",
  process: "/app/engines/:engine/processes/:process",
  instances: "/app/engines/:engine/instances",
  instance: "/app/engines/:engine/instances/:instance",
  incident: "/app/engines/:engine/instances/:instance/incidents/:incident",
  incidents: "/app/engines/:engine/incidents",
  jobs: "/app/engines/:engine/jobs",
  cockpit: "/app/cockpit",
} as const

/** The routes `pages.json` lists, as the server's router patterns. */
export const PAGE_PATTERNS: readonly string[] = Object.values(PAGES)

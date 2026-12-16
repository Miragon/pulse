/**
 * Engine ids the host simulation configures (global-setup.ts) and the
 * scenarios address through a tool's `engine` argument (host-sim.spec.ts).
 * Kept dependency-free so the spec's workers never load the server graph.
 */
export const HEALTHY_ENGINE = "stub"
/** Answers every engine request with a 503 (turns any tool into a real `isError` result). */
export const BROKEN_ENGINE = "down"
/** Real-sized data: long names and keys, 160 instances, 73 jobs (`realistic-engine.ts`). */
export const REALISTIC_ENGINE = "realistic"
/** The stub's chain engine (`chain-engine.ts`), test:web's `chain` deployment's one engine. */
export const CHAIN_ENGINE = "shop"
/** The stub's tenant engine (`tenant-engine.ts`), test:web's `tenants` deployment's one engine. */
export const TENANT_ENGINE = "labels"
/** The stub's engine at history level NONE, test:web's `noHistory` deployment's one engine. */
export const NO_HISTORY_ENGINE = "lean"
/**
 * test:web's `incidents` deployment's Camunda 7 engine: the request-count goldens' medium world
 * (thousands of open root incidents of two failures), whose cause list's read stops at 2,000.
 */
export const BUSY_ENGINE = "busy"
/**
 * Env var carrying the stub engine's origin to the workers (set by
 * global-setup.ts). Its `/__control/*` routes let a scenario hold an answer.
 */
export const ENGINE_CONTROL_ENV = "HOST_SIM_ENGINE_URL"
/** Env var carrying the host page of the realistic engine's deployment (set by global-setup.ts). */
export const REALISTIC_HOST_ENV = "HOST_SIM_REALISTIC_URL"
/** A profile the server refuses (its secret's variable is not set): the landing lists it. */
export const REFUSED_ENGINE = "locked"
/** An engine that answers the server's login with a 401: it runs, so it is not unreachable. */
export const LOGIN_REFUSED_ENGINE = "wrong-login"
/** An engine that denies the server's account the read with a 403: it runs too. */
export const ACCESS_DENIED_ENGINE = "no-access"
/**
 * Env var carrying the host page of the deployment with a refused profile and two engines that
 * refuse the server's login (global-setup.ts).
 */
export const REFUSED_HOST_ENV = "HOST_SIM_REFUSED_URL"
/** A Camunda 8 profile the server refuses (its client secret's variable is not set). */
export const REFUSED_C8_ENGINE = "c8-locked"
/**
 * Env vars carrying the host pages of the deployments with a refused profile of the other dialect
 * (global-setup.ts): the stub beside REFUSED_C8_ENGINE, whose feeds' engine enums name the stub
 * alone, and a Camunda 8 engine beside REFUSED_ENGINE, which registers no feed of one engine.
 */
export const REFUSED_C8_HOST_ENV = "HOST_SIM_REFUSED_C8_URL"
export const C8_ALONE_REFUSED_HOST_ENV = "HOST_SIM_C8_ALONE_REFUSED_URL"
/** Env var carrying the host page of the deployment with a module's own view (global-setup.ts). */
export const OWN_VIEW_HOST_ENV = "HOST_SIM_OWN_VIEW_URL"
/** That module's view tool and feed (own-view-module.ts). */
export const OWN_VIEW_TOOL = "board_show_board"
export const OWN_VIEW_FEED = "board_cards_data"
/**
 * Env var carrying the host page of a server that is not Pulse's (plain-server.ts), whose view is
 * built on the kit and mounted with `mountView` (kit-view.spec.ts; set by global-setup.ts).
 */
export const KIT_VIEW_HOST_ENV = "HOST_SIM_KIT_VIEW_URL"
/** That server's view tool, the app-only read its view calls on Refresh, and its document's URI. */
export const KIT_VIEW_TOOL = "desk_tickets_view"
export const KIT_VIEW_READ = "desk_tickets_per_day"
export const KIT_VIEW_URI = "ui://desk/tickets.html"
/**
 * Env var carrying the host page of the deployment with board files (`fixtures/boards`, through
 * ENGINE_BOARDS_DIR) over the healthy and the broken engine (set by global-setup.ts).
 */
export const BOARD_HOST_ENV = "HOST_SIM_BOARD_URL"
/** Its board over both engines, every kind of tile and one the file breaks. */
export const INVOICES_BOARD = "invoices"
/** Its board file that gives no board (its title is missing). */
export const BROKEN_BOARD = "broken"
/**
 * Env var carrying the host page of the deployment with one engine, the healthy one, and a board
 * over it (`fixtures/one-engine-boards`): the landing shows with one engine too (set by
 * global-setup.ts).
 */
export const ONE_ENGINE_BOARD_HOST_ENV = "HOST_SIM_ONE_ENGINE_BOARD_URL"
/** Its board over the healthy engine. */
export const APPROVALS_BOARD = "approvals"
/**
 * Env var carrying the host page of the Camunda 8 deployment (global-setup.ts): the healthy stub
 * engine beside a loopback Camunda 8 cluster (c8-engine.ts) under two profiles, and a board over
 * the stub and one of them (`fixtures/camunda8-boards`).
 */
export const CAMUNDA8_HOST_ENV = "HOST_SIM_CAMUNDA8_URL"
/** Env var carrying that cluster's origin, whose control counts what it was asked. */
export const C8_CONTROL_ENV = "HOST_SIM_C8_ENGINE_URL"
/** The Camunda 8 engine a board names: client credentials, its Operate at C8_OPERATE. */
export const C8_ENGINE = "c8-orders"
/** A Camunda 8 engine no board names, on the same cluster. */
export const C8_UNBOARDED_ENGINE = "c8-billing"
/** The C8 engine's web app, as its profile's cockpitUrl names it. */
export const C8_OPERATE = "https://operate.example.com/operate"
/**
 * test:web's `pastCap` deployment's Camunda 8 engine: a cluster past its cap of 10,000 processes
 * with running instances (`c8-past-the-cap.ts`), whose engine screen fails and whose verdict the
 * server judges all the same (owner decision B of #941).
 */
export const C8_PAST_CAP_ENGINE = "c8-past-cap"
/** The board over the stub and the C8 engine. */
export const ORDERS_BOARD = "orders"
/**
 * Env vars carrying the host page of the deployment under OAuth whose cluster takes writes
 * (global-setup.ts, #842 S6), a loopback cluster of its own under one profile that says
 * `"readOnly": false`, the host's client signed in to a loopback realm, and that cluster's origin,
 * whose control counts what it was asked apart from the other deployments' cluster.
 */
export const C8_WRITES_HOST_ENV = "HOST_SIM_C8_WRITES_URL"
export const C8_WRITES_CONTROL_ENV = "HOST_SIM_C8_WRITES_ENGINE_URL"
/** The same cluster's deployment under `engine:admin`, which offers its cancel too (#842 S8). */
export const C8_WRITES_ADMIN_HOST_ENV = "HOST_SIM_C8_WRITES_ADMIN_URL"
/** That deployment's cluster, which takes the retry of an incident. */
export const C8_WRITABLE_ENGINE = "c8-writable"

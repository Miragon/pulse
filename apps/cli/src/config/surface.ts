/**
 * What the CLI serves of an engine of each API dialect, as the MCP server's `surfaceOf`: on the
 * Camunda 7 REST API none, Basic, an OAuth login of a person, a bearer token and the client
 * credentials grant (#929), and any process engine; on a Camunda 8 cluster none, Basic, a bearer
 * token from elsewhere and the client credentials grant, and the cluster alone, which names no
 * process engine. A profile is judged by
 * its own dialect when the file is read (profile-file.ts); a run by the dialect of the flavor it
 * resolved, so a flag or a variable that names what its engine cannot take fails (CONFIG), never
 * ignored.
 */

import {
  type Dialect,
  dialectOf,
  type Profile,
  type Problem,
  refusalsOn,
  type Surface,
} from "@miragon/pulse-profile"
import { configError } from "./config-error.js"
import {
  type AuthType,
  CLUSTER_DEFAULT_URL,
  DEFAULT_FLAVOR,
  DEFAULT_URL,
  ENV,
  type Flavor,
  PROFILE_FLAVORS,
  type Profile as StoredProfile,
  type Source,
} from "./types.js"

/** The auth types the CLI signs in with, by the dialect of the engine. */
export const SERVED_AUTH_TYPES: Readonly<Record<Dialect, readonly AuthType[]>> = {
  c7: ["none", "basic", "oauth", "bearer", "clientCredentials"],
  c8: ["none", "basic", "bearer", "clientCredentials"],
}

/** The engines of a dialect, as a refused sign-in names them. */
const ENGINES: Readonly<Record<Dialect, readonly [string, string]>> = {
  c7: ["An engine of the Camunda 7 REST API", "such an engine"],
  c8: ["A Camunda 8 cluster", "a cluster"],
}

/** What the CLI serves of a profile of `dialect`: a URL from it or else from a flag, every key. */
export function surfaceOf(dialect: Dialect): Surface {
  return {
    dialects: [dialect],
    authTypes: SERVED_AUTH_TYPES[dialect],
    urlRequired: false,
    defaultEngineOnly: dialect === "c8",
    refusedKeys: [],
  }
}

/** Why the CLI cannot use the usable `profile`, by the surface of its own dialect. */
export const refusalsOf = (profile: Profile): readonly Problem[] =>
  refusalsOn(profile, surfaceOf(dialectOf(profile)))

/** The dialect of a flavor: the profile format's one table. */
export const dialectOfFlavor = (flavor: Flavor): Dialect => PROFILE_FLAVORS[flavor]

/** The dialect a profile as the file stores it names: its flavor's, the default one's without. */
export const storedDialect = (profile: StoredProfile | undefined): Dialect =>
  dialectOfFlavor(profile?.flavor ?? DEFAULT_FLAVOR)

/** The REST root without a URL: the engine's `/engine-rest`, a cluster's `/v2`. */
export const defaultUrlOf = (flavor: Flavor): string =>
  dialectOfFlavor(flavor) === "c8" ? CLUSTER_DEFAULT_URL : DEFAULT_URL

/** Where a resolved setting came from, as a message names it. */
function sourceOf(source: Source, variable: string, flag: string): string {
  if (source === "flag") return flag
  return source === "env" ? variable : "the profile"
}

/**
 * Refuses (CONFIG) an auth type the CLI does not sign in to an engine of `dialect` with (an OAuth
 * login on a cluster), before its settings are read, so no
 * message sends the run to settings the engine then refuses. A profile of the engine's own flavor
 * is refused when the file is read; this holds the flags, the variables and a profile of another
 * flavor whose run `--flavor` turned to another dialect.
 */
export function refuseAuthOn(dialect: Dialect, type: AuthType, source: Source): void {
  const served = SERVED_AUTH_TYPES[dialect]
  if (served.includes(type)) return
  const [engines, one] = ENGINES[dialect]
  throw configError(
    `${engines} takes no ${type} sign-in (from ${sourceOf(source, ENV.auth, "--auth")})`,
    `On ${one} the CLI signs in with ${served.join(", ")}: choose one with --auth or ${ENV.auth}, or another profile.`,
  )
}

/**
 * Refuses (CONFIG) a process engine other than `default` on a cluster, which names none, from a
 * flag, a variable or a profile of another flavor whose run `--flavor` turned to a cluster;
 * `default`, the name of the engine a run reads without one, passes (the profile format's
 * `defaultEngineOnly`).
 */
export function refuseEngineOn(flavor: Flavor, engine: string | undefined, source: Source): void {
  if (dialectOfFlavor(flavor) !== "c8" || engine === undefined || engine === "default") return
  throw configError(
    `A Camunda 8 cluster has no process engine "${engine}" (from ${sourceOf(source, ENV.engine, "--engine")})`,
    `A cluster names no process engine: remove --engine, ${ENV.engine} or the profile's engine.`,
  )
}

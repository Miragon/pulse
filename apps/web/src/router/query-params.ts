/*
 * How the ids of a place ride in an address's query (routes.ts's `Address`): each id's parameter,
 * its name there and its value both ways.
 */

import { nonEmpty } from "./paths.js"

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/**
 * How an id of a place rides in an address's query: its name there and its value both ways. `write`
 * gives the value's text in `place`, null where the address leaves it out (the default), undefined
 * for a value the address does not carry; `read` gives the value of a text in `query`, undefined
 * for one it does not read.
 */
export interface QueryParam {
  readonly id: string
  readonly name: string
  readonly write: (value: unknown, place: Place) => string | null | undefined
  readonly read: (text: string, query: URLSearchParams) => unknown
}

/** An id that is a text in the address too. */
export const text = (id: string, name: string): QueryParam => ({
  id,
  name,
  write: (value) => (typeof value === "string" ? value : undefined),
  read: (value) => value,
})

/** A flag: `true` in the address where it is set, left out where it is not (its default). */
export const flag = (id: string, name: string): QueryParam => ({
  id,
  name,
  write: (value) => (value === true ? "true" : value === false ? null : undefined),
  read: (value) => (value === "true" ? true : undefined),
})

/**
 * A process's tenant (`tenant`): its id in the address, an empty one none, as the process screen
 * reads a key without a tenant: the key's process without one where it has one.
 */
export const tenant = (id: string, name: string): QueryParam => ({
  ...text(id, name),
  read: nonEmpty,
})

/** One value of an id, which the address spells as a word of its own. */
export const word = (id: string, name: string, value: string, spelled: string): QueryParam => ({
  id,
  name,
  write: (given) => (given === value ? spelled : undefined),
  read: (given) => (given === spelled ? value : undefined),
})

/** The text of a list's tenant: a tenant's id, empty for none; undefined for any other value. */
function listTenantText(value: unknown): string | undefined {
  if (value === null) return ""
  return typeof value === "string" && value !== "" ? value : undefined
}

/**
 * The tenant a list of a key's runs is narrowed to (`onlyTenant`, the cockpit's jobs): the runs in
 * a tenant by its id, those in none by an empty one, which is no tenant's id (the tool takes an id
 * of one character at least), so the list reopens as it was; without it the key's runs in every
 * tenant. Only beside the key (`key`), whose runs it narrows: the address carries no tenant of a
 * list of every process and reads none without the key, as the incident screen reads a tenant
 * beside a process alone; an empty id it does not carry, for the tool to refuse.
 */
export const listTenant = (id: string, name: string, key: QueryParam): QueryParam => ({
  id,
  name,
  write: (value, place) => (place[key.id] === undefined ? undefined : listTenantText(value)),
  read: (value, query) => (query.get(key.name) ? (nonEmpty(value) ?? null) : undefined),
})

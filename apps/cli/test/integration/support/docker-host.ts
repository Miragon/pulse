/**
 * The Docker host of the OAuth topology as its http URLs name it (the issuer, the gateway's REST
 * root): pulse takes an http issuer, and sends a token over http, only on one of the profile
 * format's loopback hosts (isLoopbackHost), which spells an IPv6 address as a URL's host does, in
 * brackets.
 */

import { isLoopbackHost } from "@miragon/pulse-profile"

/** `host` (as Testcontainers reports it) as a URL's host, or the error that it is not loopback. */
export function loopbackHostOf(host: string): string {
  const urlHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host
  if (!isLoopbackHost(urlHost)) {
    throw new Error(
      `The Docker host is "${host}", not this machine: pulse accepts http issuers only on ` +
        "loopback hosts, so the OAuth integration test needs a local Docker daemon",
    )
  }
  return urlHost
}

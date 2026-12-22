/**
 * Writes on a server without OAuth. Nobody signs in there, so a toolset above a module's read-only
 * floor hands its writes to anyone who reaches the port, and a provider whose variables are missing
 * or misspelled beside `MCP_ACTIVE_MODULES=engine:admin` leaves exactly that behind. The boot
 * therefore refuses it until the operator says yes with `MCP_ALLOW_UNAUTHENTICATED_WRITES=true`.
 * The bind address is no yes: a published port, a tunnel or a gateway reaches a loopback server too.
 */
export const UNAUTHENTICATED_WRITES_ENV_VAR = "MCP_ALLOW_UNAUTHENTICATED_WRITES"

/** Strict, as the engine module reads ENGINE_ALLOW_DEPLOYMENTS: blank is unset, a typo throws. */
function isAllowed(env: NodeJS.ProcessEnv): boolean {
  const value = env[UNAUTHENTICATED_WRITES_ENV_VAR]?.trim() || "false"
  if (value !== "true" && value !== "false") {
    throw new Error(
      `${UNAUTHENTICATED_WRITES_ENV_VAR} must be exactly "true" or "false" (or unset)`,
    )
  }
  return value === "true"
}

/**
 * Throws where a boot without OAuth runs `aboveFloor` (each `module:toolset` above its module's
 * read-only floor) without the operator's yes. Beside OAuth the yes changes nothing yet, but it
 * would open the server the day the provider's variables go missing, so the boot warns.
 */
export function guardUnauthenticatedWrites(
  env: NodeJS.ProcessEnv,
  label: string,
  boot: { authenticated: boolean; aboveFloor: readonly string[] },
): void {
  const allowed = isAllowed(env)
  if (boot.authenticated) {
    if (!allowed) return
    console.warn(
      `[${label}] ${UNAUTHENTICATED_WRITES_ENV_VAR}=true changes nothing beside an OAuth provider, but would open this server's writes to anyone who reaches it once the provider's MCP_OAUTH_* variables are gone: unset it.`,
    )
    return
  }
  if (allowed || boot.aboveFloor.length === 0) return
  throw new Error(
    `[${label}] MCP_ACTIVE_MODULES asks for ${boot.aboveFloor.join(", ")}, but no OAuth provider is configured, so anyone who reaches this server could write. ` +
      `Set one provider's MCP_OAUTH_* variables, or ${UNAUTHENTICATED_WRITES_ENV_VAR}=true if only trusted callers reach it or a gateway in front of it terminates auth.`,
  )
}

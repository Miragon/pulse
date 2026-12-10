import { ENGINE_WIDGET_ACTIONS_DATA, type EngineWidgetAction } from "../tool-names.js"
import { useToolQuery } from "@miragon/pulse-widget-shell/widgets"

interface WidgetActionsFeed {
  allowedActions?: string[]
  /** The engines whose profile is read-only: no write runs there, whatever the toolset. */
  readOnlyEngines?: string[]
  /**
   * Per write, the engines that take writes but not this one, of a dialect its mark does not
   * serve: a Camunda 7 REST write on a cluster that takes the contract's retry.
   */
  unservedEngines?: Record<string, string[]>
  /** Beside a cluster the contract's retry runs on, the incident types it takes (c8-core's rule). */
  clusterRetryTypes?: string[]
}

// The key sits outside the `engine:` prefix on purpose: the answer is deployment config, and
// the cockpit's Refresh (`refreshCockpitData`) re-reads that namespace. Undefined until it
// answers, on error, and where the host writes nothing (a page), which never asks.
function useWidgetActions(writes: boolean): WidgetActionsFeed | undefined {
  return useToolQuery<WidgetActionsFeed>(
    ["engine-widget-actions"],
    ENGINE_WIDGET_ACTIONS_DATA,
    {},
    { enabled: writes },
  ).data
}

/** The engines `action` runs on none of: the read-only ones, those of a dialect it does not serve. */
function closedFor(feed: WidgetActionsFeed | undefined, action: EngineWidgetAction): string[] {
  return [...(feed?.readOnlyEngines ?? []), ...(feed?.unservedEngines?.[action] ?? [])]
}

// A disallowed button is not rendered: the toolset is deployment-wide and a read-only profile
// engine-wide, so a disabled control raises a question the user cannot act on. Fails closed until
// the feed answers (a button may appear late, never vanish under the cursor). Widgets read this
// via `useEngineAction`, so write and gate travel together. `engine` is the engine the write goes
// to, a required argument: without one the write goes to the default engine, which may be the
// read-only one, so it stays closed while any engine's profile is read-only or of a dialect the
// write does not serve. `writes` is the host's: where it writes nothing, nothing is asked and
// nothing runs.
export function useCanRun(
  writes: boolean,
): (action: EngineWidgetAction, engine: string | undefined) => boolean {
  const feed = useWidgetActions(writes)
  return (action, engine) => {
    if (!(feed?.allowedActions?.includes(action) ?? false)) return false
    const closed = closedFor(feed, action)
    return engine === undefined ? closed.length === 0 : !closed.includes(engine)
  }
}

/**
 * The incident types a cluster's retry takes, as the gate feed names them beside a cluster it runs
 * on; none until it answers, and where the host writes nothing. Read by the primitive alone
 * (`useFixAllowed`), whose plan-a-fix gate it narrows to the causes a retry takes.
 */
export function useClusterRetryTypes(writes: boolean): readonly string[] {
  return useWidgetActions(writes)?.clusterRetryTypes ?? []
}

/**
 * Renders a widget WITHOUT a host: fake tools, a log of what it asked the host to do and the
 * model context it reported. It mounts the same host contexts as the ext-apps adapter
 * (`HostContexts`: display mode, fullscreen switch, inline budget, view host), a query client,
 * the icon stroke and toasts, so a widget test needs no host. Not mounted: `HostDocument`
 * (theme, fonts, the measured inline fit) and `LocaleGate`. In its place the tree reads `locale`
 * (else an outer `LocaleProvider`'s, else English), and the formatters of `@miragon/pulse-ui`
 * render in that locale and `host.timeZone`, published as the gate publishes the host's before
 * the tree renders and put back on unmount: a widget test formats a number or a date the same on
 * every machine, never in the machine's locale.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import { LocaleProvider, ToastProvider, ICON_STROKE, useLocale } from "@miragon/pulse-ui"
import { LucideProvider } from "lucide-react"
import type { ToolResult } from "../protocol/tool-result.js"
import { formatLocaleOf, isFormatLocale, usePublishedFormatLocale } from "./format-locale.js"
import { HostContexts, type RequestDisplayMode } from "./host-contexts.js"
import { chatRefusalOf } from "./other-connector.js"
import { defaultPageHints } from "./page-hints.js"
import type { ShellHost } from "./shell-host.js"
import { createViewQueryClient } from "./tool-query.js"
import type { FollowUp, HostChrome, ToolCallOptions, ViewHost, ViewLocation } from "./view-host.js"

/**
 * What a widget asked the host; a call's `options` only where it named some, never a read's
 * `signal`.
 */
export type HostAction =
  | { type: "callTool"; name: string; args: Record<string, unknown>; options?: ToolCallOptions }
  | { type: "sendFollowUp"; prompt: string }
  | { type: "openExternal"; url: string }
  | { type: "requestDisplayMode"; mode: string }

export interface TestViewHostProps {
  /**
   * Fake tools by name. A function gets the args (may be async; a throw or reject is a transport
   * failure); a value with `structuredContent`/`content`/`isError` is returned as it is; any other
   * value is wrapped as `{ structuredContent: v, content: [{ type: "text", text }] }`. A missing
   * tool rejects with `[TestViewHost] no fake for tool "<name>"`. In a chat (`followUp` `chat`) a
   * call that names a connector other than `connector` is refused before any fake runs, as a
   * chat's host refuses it (`describeError`'s `otherConnector`); off a chat the page's caller
   * decides, so the fake answers it.
   */
  tools?: Readonly<Record<string, unknown>>
  /**
   * Every tool call (with the options a page's read named: `refresh`, `connector`), follow-up,
   * link and display-mode request, in order.
   */
  onHostAction?: (action: HostAction) => void
  /** Each mounted `HostModelContext` reports its content (last writer wins). */
  onModelContext?: (text: string) => void
  /** What a hand-off does here (`ViewHost.followUp`); default `chat`, as in a chat host. */
  followUp?: FollowUp
  /**
   * In a chat, the view's own server by its connector name (`mountViews`' `connector`), which a
   * call may name; default none, so a chat refuses every call that names a connector. Off a chat,
   * the page's own connection (`ViewHost.connector`, `mountApp`'s `connector`): the words of a
   * failure of a read that names no connection name it, as on the mounted page.
   */
  connector?: string
  /**
   * Whether a view may write here (`ViewHost.writes`); default true, as in a chat host. False
   * renders a widget as a page outside a chat shows it, with no write control.
   */
  writes?: boolean
  /**
   * The page's start page (`ViewHost.startPage`); default none, as in a chat host. Off a chat it
   * picks the page's words as `mountApp` does: Pulse's, which lead to it, with one, else the
   * neutral ones (`NEUTRAL_PAGE_HINTS`).
   */
  startPage?: string
  /** The page's address (`ViewHost.location`); default none, as in a chat host. */
  location?: ViewLocation
  /** The page's chrome around the view (`ViewHost.chrome`); default none, as in a chat host. */
  chrome?: HostChrome
  /**
   * Merged over `{ connected: true, displayMode: "inline", availableDisplayModes: [] }`. Its
   * `timeZone` is the formatters' zone, as a host's is (unknown or none: the runtime's own).
   */
  host?: Partial<ShellHost>
  /** Default: `createTestQueryClient()`, once per mount. */
  client?: QueryClient
  /**
   * Wraps a `LocaleProvider` only when given, so an outer one wins. Either way the formatters
   * render in the locale the tree reads (this one, else the outer provider's, else English).
   */
  locale?: string
  children: ReactNode
}

/** The view's defaults without retries, so a failing fake fails at once. */
export function createTestQueryClient(): QueryClient {
  const client = createViewQueryClient()
  client.setDefaultOptions({
    ...client.getDefaultOptions(),
    queries: { ...client.getDefaultOptions().queries, retry: false },
    mutations: { retry: false },
  })
  return client
}

function isResult(value: unknown): value is ToolResult {
  return (
    typeof value === "object" &&
    value !== null &&
    ("structuredContent" in value || "content" in value || "isError" in value)
  )
}

function toResult(value: unknown): ToolResult {
  if (isResult(value)) return value
  const text = typeof value === "string" ? value : JSON.stringify(value)
  return { structuredContent: value, content: [{ type: "text", text: text ?? "" }] }
}

const NO_HOST: ShellHost = { connected: true, displayMode: "inline", availableDisplayModes: [] }

/** The options a view named: a read's `signal` is TanStack's, which every read hands on. */
function namedOptions(options: ToolCallOptions | undefined): ToolCallOptions | undefined {
  const named = Object.entries(options ?? {}).filter(([key]) => key !== "signal")
  return options === undefined || (named.length === 0 && "signal" in options)
    ? undefined
    : Object.fromEntries(named)
}

type ModelContextSink = ((text: string) => void) | undefined

const ModelContextSinkContext = createContext<ModelContextSink>(undefined)

function FakeModelContext({ content, children }: { content: string; children?: ReactNode }) {
  const report = useContext(ModelContextSinkContext)
  useEffect(() => {
    report?.(content)
  }, [report, content])
  return children
}

interface FakeHostOptions {
  record?: (action: HostAction) => void
  followUp?: FollowUp
  connector?: string
  writes?: boolean
  startPage?: string
  location?: ViewLocation
  chrome?: HostChrome
}

function createFakeHost(
  tools: Readonly<Record<string, unknown>> = {},
  {
    record = () => undefined,
    followUp = "chat",
    connector,
    writes = true,
    startPage,
    location,
    chrome,
  }: FakeHostOptions,
): ViewHost {
  return {
    callTool: async (name, args = {}, options) => {
      const callArgs = args as Record<string, unknown>
      const named = namedOptions(options)
      record({ type: "callTool", name, args: callArgs, ...(named && { options: named }) })
      const refusal =
        followUp === "chat" ? chatRefusalOf(name, options?.connector, connector) : undefined
      if (refusal !== undefined) throw refusal
      if (!Object.hasOwn(tools, name)) throw new Error(`[TestViewHost] no fake for tool "${name}"`)
      const fake = tools[name]
      const value: unknown =
        typeof fake === "function" ? await (fake as (a: unknown) => unknown)(callArgs) : fake
      return toResult(value)
    },
    sendFollowUp: (prompt) => record({ type: "sendFollowUp", prompt }),
    followUp,
    // A page's host brings its words of what to do after a failure, as `mountApp`'s default; a
    // chat's none.
    ...(followUp === "chat" ? {} : { pageHints: defaultPageHints(startPage) }),
    writes,
    startPage,
    // A page's own connection, which a chat's host leaves to `mountViews`: its words name it.
    ...(followUp === "chat" || connector === undefined ? {} : { connector }),
    ...(location === undefined ? {} : { location }),
    ...(chrome === undefined ? {} : { chrome }),
    openExternal: (url) => record({ type: "openExternal", url }),
    ModelContext: FakeModelContext,
  }
}

export function TestViewHost({
  tools,
  onHostAction,
  onModelContext,
  followUp,
  connector,
  writes,
  startPage,
  location,
  chrome,
  host,
  client,
  locale,
  children,
}: TestViewHostProps) {
  const fake = useMemo(
    () =>
      createFakeHost(tools, {
        record: onHostAction,
        followUp,
        connector,
        writes,
        startPage,
        location,
        chrome,
      }),
    [tools, onHostAction, followUp, connector, writes, startPage, location, chrome],
  )
  const [ownClient] = useState(createTestQueryClient)
  const shell = useMemo<ShellHost>(() => ({ ...NO_HOST, ...host }), [host])
  const request = useCallback<RequestDisplayMode>(
    (mode) => onHostAction?.({ type: "requestDisplayMode", mode }),
    [onHostAction],
  )
  const outerLocale = useLocale()
  const target = useMemo(
    () => formatLocaleOf(locale ?? outerLocale, shell.timeZone),
    [locale, outerLocale, shell.timeZone],
  )
  const published = usePublishedFormatLocale(target)
  const [ready, setReady] = useState(false)
  if (!ready && isFormatLocale(published, target)) setReady(true)
  if (!ready) return null

  const tree = (
    <ModelContextSinkContext.Provider value={onModelContext}>
      <HostContexts shell={shell} host={fake} requestDisplayMode={request}>
        <QueryClientProvider client={client ?? ownClient}>
          <LucideProvider strokeWidth={ICON_STROKE}>
            <ToastProvider>{children}</ToastProvider>
          </LucideProvider>
        </QueryClientProvider>
      </HostContexts>
    </ModelContextSinkContext.Provider>
  )
  return locale === undefined ? tree : <LocaleProvider locale={locale}>{tree}</LocaleProvider>
}

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { VIEW_BUNDLE_DEDUPE } from "@miragon/pulse-widget-shell/server"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import { pageKeyRefusal } from "./fixtures/fixture.ts"
import * as pageConfig from "./src/page.config.ts"
import type { Variant } from "./src/page.config.ts"

/**
 * The artifact's three files: `pnpm build` writes dist/index.html (the page content a Claude
 * artifact wraps in its own skeleton: no <html>, <head> or <body>), dist/app.js and
 * dist/pulse-ui.css, with fixed names. app.js is ONE classic script (an IIFE, no import or
 * export), loaded by a plain `<script src="app.js">` after the root: a module script from the
 * artifact's own files may fail in the artifact's sandboxed frame, whose origin is null, under
 * CORS. pulse-ui.css is pulse-ui's stylesheet for a page without a build (its
 * dist/browser/pulse-ui.css) as it ships: the theme, following the root's data-theme and else the
 * OS, every class the kit renders and its documented layout utilities, which are the only classes
 * the page's own elements use (test/brand.test.ts holds them to it). `vite build --mode fixtures`
 * builds the same page on the fixtures into shots/dist for `pnpm shot`; `pnpm dev` serves it on
 * the fixtures as a module, as Vite's dev server does, and with MCP_URL set live: the page's calls
 * go to the dev server, which calls that Pulse MCP server through the recorder's client for the
 * tools of PAGE_TOOLS alone, and another connector of CONNECTORS at its MCP_URL_<ID> for its own
 * tools alone, the credentials staying here (scripts/live-calls.ts, fixtures/live.tsx).
 * `resolve.dedupe` is widget-shell's `VIEW_BUNDLE_DEDUPE`, whole: the page's React, React Query,
 * pulse-ui and widget-shell must be ONE copy each, or the sections read contexts widget-shell's
 * mount never provided (no query client, the kit's English words). src/page.tsx is the variant's
 * page alone (`variantPage`), so no other variant's files reach the build.
 */

/**
 * Each variant's page: its module and the component it exports, which src/page.tsx re-exports as
 * `Page` through `virtual:variant-page` (src/variant-page.d.ts types it). Only the page of VARIANT
 * is read, so a copy may delete the files of the variants it does not build.
 */
const VARIANT_PAGES = {
  camunda7: { module: "./src/app.tsx", component: "App" },
  camunda8: { module: "./src/screen-app.tsx", component: "ScreenApp" },
  connector: { module: "./src/connector-app.tsx", component: "ConnectorApp" },
} as const satisfies Record<Variant, { module: string; component: string }>

const VARIANT_PAGE = "virtual:variant-page"

const PAGE = new URL("./src/page.html", import.meta.url)

/**
 * pulse-ui's stylesheet for a page without a build, in the installed package (a direct dependency,
 * so its folder is node_modules/@miragon/pulse-ui beside this file).
 */
export const STYLESHEET = fileURLToPath(
  new URL("./node_modules/@miragon/pulse-ui/dist/browser/pulse-ui.css", import.meta.url),
)
const STYLESHEET_NAME = "pulse-ui.css"

/** The page's content: src/page.html as it is. */
export function pageContent(): string {
  return readFileSync(PAGE, "utf8")
}

/** The dev page: the page's content in index.html's skeleton, on the fixtures or `live`. */
function devPage(html: string, live: boolean): string {
  const entry = live ? "/fixtures/live.tsx" : "/fixtures/dev.tsx"
  const page = pageContent().replace(
    '<script src="app.js">',
    `<script type="module" src="${entry}">`,
  )
  return html.replace("<!-- artifact-page -->", page)
}

/**
 * Stops `pnpm dev`, `pnpm build` and so `pnpm test` before Vite reads the page where
 * src/page.config.ts names no page: a copy that still sets PROCESS_KEY, PAGE_KEY's name before,
 * hears what to rename (`pageKeyRefusal`), where the page's named import of PAGE_KEY would fail
 * the build on a missing export and leave the dev page blank.
 */
function pageKey(): Plugin {
  return {
    name: "page-key",
    config() {
      const refusal = pageKeyRefusal(pageConfig)
      if (refusal !== null) throw new Error(refusal)
    },
  }
}

/** `virtual:variant-page`: the page of VARIANT, its component as `Page`, from its own module. */
function variantPage(): Plugin {
  const resolved = `\0${VARIANT_PAGE}`
  return {
    name: "variant-page",
    resolveId: (id) => (id === VARIANT_PAGE ? resolved : undefined),
    load(id) {
      if (id !== resolved) return undefined
      const { module, component } = VARIANT_PAGES[pageConfig.VARIANT]
      const file = fileURLToPath(new URL(module, import.meta.url))
      return `export { ${component} as Page } from ${JSON.stringify(file)}`
    },
  }
}

function artifactPage(): Plugin {
  // The servers `pnpm dev` reads live and their credentials (MCP_TOKEN, each MCP_HEADER_<NAME>,
  // and another connector's by its id), as the dev server started; none without MCP_URL.
  const env = { ...process.env }
  const address = env.MCP_URL ?? ""
  const live = address !== ""
  return {
    name: "artifact-page",
    transformIndexHtml: { order: "pre", handler: (html) => devPage(html, live) },
    async configureServer(server) {
      server.middlewares.use(`/${STYLESHEET_NAME}`, (_request, response) => {
        response.setHeader("content-type", "text/css; charset=utf-8")
        response.end(readFileSync(STYLESHEET))
      })
      if (!live) return
      const { LIVE_CALL_PATH, liveCalls, liveLines } = await import("./scripts/live-calls.ts")
      const { logger } = server.config
      const calls = liveCalls(env, (line) => logger.error(`live: ${line}`))
      server.middlewares.use(
        LIVE_CALL_PATH,
        (request, response) => void calls.handle(request, response),
      )
      server.httpServer?.once("close", () => void calls.close())
      for (const line of liveLines(env)) logger.info(`  live: ${line}`)
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "index.html", source: pageContent() })
      this.emitFile({ type: "asset", fileName: STYLESHEET_NAME, source: readFileSync(STYLESHEET) })
    },
  }
}

export default defineConfig(({ mode }) => {
  const fixtures = mode === "fixtures"
  return {
    plugins: [pageKey(), variantPage(), react(), artifactPage()],
    publicDir: false,
    resolve: { dedupe: [...VIEW_BUNDLE_DEDUPE] },
    build: {
      outDir: fixtures ? "shots/dist" : "dist",
      emptyOutDir: true,
      modulePreload: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 2048,
      rolldownOptions: {
        input: fixtures ? "fixtures/dev.tsx" : "src/artifact.tsx",
        output: {
          format: "iife",
          entryFileNames: "app.js",
          codeSplitting: false,
        },
      },
    },
  }
})

import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { build, type Rolldown } from "vite"
import { VIEW_BUNDLE_DEDUPE } from "@miragon/pulse-widget-shell/server"

const ROOT = path.join(import.meta.dirname, "kit-view")

const escapeScript = (code: string) =>
  code.replaceAll(/<\/script/gi, "<\\/script").replaceAll("<!--", "\\x3C!--")
const escapeStyle = (css: string) => css.replaceAll(/<\/style/gi, "<\\/style")

function outputOf(result: Awaited<ReturnType<typeof build>>): Rolldown.RolldownOutput {
  const [output] = Array.isArray(result) ? result : [result]
  if (output === undefined || !("output" in output)) throw new Error("the kit view built nothing")
  return output
}

/**
 * The finished document of a customer's view (kit-view/main.ts), built as a server in any
 * language would ship it and docs/kit/views.md describes: one Vite build of an entry that calls
 * `mountView`, with `VIEW_BUNDLE_DEDUPE` spread whole, its script and stylesheet inlined into one
 * HTML file on a transparent ground, so the host's shows. Nothing of Pulse's boot writes it: no
 * prelude, no view config, no font route.
 */
export async function buildKitViewDocument(): Promise<string> {
  const { output } = outputOf(
    await build({
      configFile: false,
      root: ROOT,
      logLevel: "warn",
      plugins: [react(), tailwindcss()],
      resolve: { dedupe: [...VIEW_BUNDLE_DEDUPE] },
      build: {
        write: false,
        assetsInlineLimit: 100_000_000,
        cssCodeSplit: false,
        chunkSizeWarningLimit: 2000,
        rolldownOptions: {
          input: path.join(ROOT, "main.ts"),
          output: { codeSplitting: false },
        },
      },
    }),
  )
  const script = output.flatMap((part) => (part.type === "chunk" ? [part.code] : [])).join("\n")
  const style = output
    .flatMap((part) => (part.type === "asset" && part.fileName.endsWith(".css") ? [part] : []))
    .map((part) => (typeof part.source === "string" ? part.source : Buffer.from(part.source)))
    .join("\n")
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>html,body,#root{background:transparent}html,body{margin:0}</style>
<style>${escapeStyle(style)}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${escapeScript(script)}</script>
</body>
</html>`
}

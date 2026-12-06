import { runInNewContext } from "node:vm"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { describe, expect, it } from "vitest"

/**
 * #576 item 6: a view document's CSP refuses eval, and zod probes `new Function` once, when its
 * first object schema is built, unless its JIT is off. ext-apps builds its schemas as its module
 * loads, before its `App` turns the JIT off, so the probe ran on every render and a host that
 * collects CSP reports got one each time. The view runtime turns it off first (`zod-jitless.ts`).
 * This bundles the runtime as a consumer's build does (esbuild, for the browser) and loads it in a
 * realm whose `Function` refuses every string, as the CSP does: nothing may ask. Outside src/ui:
 * it bundles files from disk. test:host's `inspector-run.spec.ts` listens in the built bundle.
 */

const here = fileURLToPath(new URL(".", import.meta.url))

async function runtimeBundle(): Promise<string> {
  const result = await build({
    stdin: {
      contents: `export { createViewRuntime } from "./ui/view-runtime.js"`,
      resolveDir: here,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "pulseViewRuntime",
    platform: "browser",
    logLevel: "silent",
  })
  const [output] = result.outputFiles
  if (!output) throw new Error("esbuild wrote no bundle")
  return output.text
}

describe("the view runtime under a CSP without eval", () => {
  it("loads without asking for `new Function`", async () => {
    const asked: string[] = []
    const refuse = (args: unknown[]): never => {
      asked.push(`Function(${args.map(String).join(", ")})`)
      throw new EvalError("Refused to evaluate a string as JavaScript (CSP)")
    }
    const csp = new Proxy(Function, {
      apply: (_target, _this, args: unknown[]) => refuse(args),
      construct: (_target, args: unknown[]) => refuse(args),
    })
    // What a document offers the bundle as it loads, `Function` the CSP's.
    const realm: Record<string, unknown> = {
      Function: csp,
      console,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      AbortController,
      queueMicrotask,
      setTimeout,
      clearTimeout,
    }
    runInNewContext(await runtimeBundle(), realm)
    expect(asked).toEqual([])
    // The bundle ran to its end: the runtime is there to mount.
    expect(
      typeof (realm.pulseViewRuntime as { createViewRuntime?: unknown }).createViewRuntime,
    ).toBe("function")
  }, 30_000)
})

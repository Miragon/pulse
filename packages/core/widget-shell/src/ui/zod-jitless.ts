/** Where zod keeps its configuration, shared by every copy of zod a bundle holds. */
interface ZodGlobal {
  __zod_globalConfig?: { jitless?: boolean }
}

/**
 * zod's JIT off before ext-apps builds its schemas (#576). Building an object schema probes once
 * whether `new Function` works, unless `jitless` is set; a view document's CSP refuses eval, so
 * the probe raised a `securitypolicyviolation` on every render, which a host that collects CSP
 * reports gets, though zod falls back and the view works. ext-apps' `App` sets `jitless` only in
 * its constructor, after its module built its schemas: `view-runtime.ts` imports this module
 * before ext-apps, so it runs first. zod keeps its configuration on `globalThis` (zod's `config()`
 * writes there, and a zod that loads later takes the object as it finds it), and the view half
 * imports no zod (dependency-cruiser's `widget-shell-views-browser-only`), so this writes there
 * itself; a zod that keeps its configuration to itself only probes as before.
 */
function zodJitless(): boolean {
  const config = ((globalThis as ZodGlobal).__zod_globalConfig ??= {})
  config.jitless = true
  return config.jitless
}

/** True once zod's JIT is off; the view runtime hands it on to the `App` (`allowUnsafeEval`). */
export const ZOD_JITLESS: boolean = zodJitless()

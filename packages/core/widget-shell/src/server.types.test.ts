import { describe, expect, expectTypeOf, it } from "vitest"
import type { z } from "zod"
import {
  createToolsetVocabulary,
  type showToolBinding,
  type EffectiveSelection,
  type ServerContext,
  type ToolArgs,
  type ToolConfig,
  type ToolShape,
  type ToolsetSource,
  type WidgetCspMeta,
} from "./server.js"

/**
 * The types the entry's signatures name, under the names a module imports them by (the starter's
 * exports audit of 2026-12-10): a module that keeps a show tool's config, a toolset's selection or
 * a handler apart from its call names them. Types are erased at run time: `pnpm typecheck` holds
 * them.
 */
describe("the /server entry's types", () => {
  it("names the Apps SDK's CSP a show tool's binding carries", () => {
    type Binding = ReturnType<typeof showToolBinding>
    expectTypeOf<Binding["_meta"]["openai/widgetCSP"]>().toEqualTypeOf<WidgetCspMeta | undefined>()
  })

  it("names the toolset a vocabulary selects and where it came from", () => {
    const toolsets = createToolsetVocabulary("notes", ["read-only", "operations"], "read-only")
    const floor: EffectiveSelection<"read-only" | "operations"> = toolsets.effective(undefined, {
      authenticated: false,
    })
    expectTypeOf(floor.source).toEqualTypeOf<ToolsetSource>()
    expect(floor).toEqual({ toolset: "read-only", source: "default" })
  })

  it("names a handler's validated arguments and its per-call context", () => {
    type Shape = { query: z.ZodOptional<z.ZodString> }
    type Handler = ToolConfig<object, Shape>["handler"]
    expectTypeOf<Parameters<Handler>[1]>().toEqualTypeOf<ToolArgs<Shape>>()
    expectTypeOf<ToolArgs<Shape>>().toEqualTypeOf<{ query?: string | undefined }>()
    expectTypeOf<Parameters<Handler>[2]>().toEqualTypeOf<ServerContext | undefined>()
  })

  it("names the input shape a generic of a module's own over the registrar's config takes", () => {
    const audited = <S extends ToolShape>(config: ToolConfig<object, S>) => config
    type Shape = { id: z.ZodString }
    expectTypeOf(audited<Shape>).returns.toEqualTypeOf<ToolConfig<object, Shape>>()
    expectTypeOf<ToolArgs<ToolShape>>().toEqualTypeOf<ToolArgs>()
  })
})
